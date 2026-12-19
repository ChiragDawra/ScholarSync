import { beforeAll, describe, expect, it, vi } from 'vitest'
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, type JWK } from 'jose'
import {
    MAX_MESSAGE_CHARS,
    RateLimiter,
    firebaseTokenVerifier,
    handleClaudeRequest,
    readConfig,
    type ProxyConfig,
} from '../server/claudeProxy'

const config: ProxyConfig = { anthropicApiKey: 'sk-test', firebaseProjectId: 'scholarsync-test', model: 'claude-test' }

function okFetch(text = 'Study the scheduling chapter first.') {
    return vi.fn(async () => new Response(JSON.stringify({ content: [{ type: 'text', text }] }), { status: 200 }))
}

const deps = (over: Partial<Parameters<typeof handleClaudeRequest>[2]> = {}) => ({
    verifyIdToken: async (t: string) => {
        if (t !== 'good-token') throw new Error('bad')
        return 'user-1'
    },
    fetch: okFetch() as unknown as typeof fetch,
    now: () => 1_000_000,
    ...over,
})

const req = (body: unknown, authorization = 'Bearer good-token') => ({ method: 'POST', authorization, body })

describe('handleClaudeRequest', () => {
    it('forwards only the prompt, with the server-chosen model and limits', async () => {
        const fetchMock = okFetch()
        const res = await handleClaudeRequest(
            req({ system: 'Context', message: 'How should I revise?', model: 'claude-opus-hack', max_tokens: 99999 }),
            config,
            deps({ fetch: fetchMock as unknown as typeof fetch }),
            new RateLimiter(),
        )
        expect(res).toEqual({ status: 200, body: { text: 'Study the scheduling chapter first.' } })
        const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
        expect(url).toBe('https://api.anthropic.com/v1/messages')
        expect((init.headers as Record<string, string>)['x-api-key']).toBe('sk-test')
        const sent = JSON.parse(init.body as string)
        expect(sent).toEqual({
            model: 'claude-test',
            max_tokens: 1024,
            system: 'Context',
            messages: [{ role: 'user', content: 'How should I revise?' }],
        })
    })

    it('rejects missing or invalid sign-in before calling the API', async () => {
        const fetchMock = okFetch()
        const d = deps({ fetch: fetchMock as unknown as typeof fetch })
        expect((await handleClaudeRequest(req({ message: 'hi' }, ''), config, d)).status).toBe(401)
        expect((await handleClaudeRequest(req({ message: 'hi' }, 'Bearer nope'), config, d)).status).toBe(401)
        expect(fetchMock).not.toHaveBeenCalled()
    })

    it('validates the message and method', async () => {
        const d = deps()
        expect((await handleClaudeRequest(req({ message: '   ' }), config, d)).status).toBe(400)
        expect((await handleClaudeRequest(req({ message: 'x'.repeat(MAX_MESSAGE_CHARS + 1) }), config, d)).status).toBe(400)
        expect((await handleClaudeRequest(req('not json'), config, d)).status).toBe(400)
        expect((await handleClaudeRequest({ ...req({ message: 'hi' }), method: 'GET' }, config, d)).status).toBe(405)
    })

    it('accepts a raw JSON string body (dev server)', async () => {
        const res = await handleClaudeRequest(req(JSON.stringify({ message: 'hi' })), config, deps(), new RateLimiter())
        expect(res.status).toBe(200)
    })

    it('rate-limits per user', async () => {
        const limiter = new RateLimiter(2)
        const d = deps()
        expect((await handleClaudeRequest(req({ message: 'a' }), config, d, limiter)).status).toBe(200)
        expect((await handleClaudeRequest(req({ message: 'b' }), config, d, limiter)).status).toBe(200)
        expect((await handleClaudeRequest(req({ message: 'c' }), config, d, limiter)).status).toBe(429)
    })

    it('reports 503 when the server has no key, and hides upstream errors', async () => {
        expect((await handleClaudeRequest(req({ message: 'hi' }), { ...config, anthropicApiKey: '' }, deps())).status).toBe(503)
        const failing = vi.fn(async () => new Response('{"error":{"message":"secret detail"}}', { status: 500 }))
        const res = await handleClaudeRequest(req({ message: 'hi' }), config, deps({ fetch: failing as unknown as typeof fetch }), new RateLimiter())
        expect(res.status).toBe(502)
        expect(JSON.stringify(res.body)).not.toContain('secret detail')
    })

    it('reads config from server-only env names', () => {
        expect(readConfig({ ANTHROPIC_API_KEY: 'k', VITE_FIREBASE_PROJECT_ID: 'p' })).toEqual({
            anthropicApiKey: 'k',
            firebaseProjectId: 'p',
            model: 'claude-sonnet-5-5',
        })
        expect(readConfig({ VITE_ANTHROPIC_API_KEY: 'leaky' }).anthropicApiKey).toBe('')
    })
})

describe('firebaseTokenVerifier', () => {
    let privateKey: CryptoKey
    let jwk: JWK
    beforeAll(async () => {
        const pair = await generateKeyPair('RS256')
        privateKey = pair.privateKey
        jwk = { ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'RS256' }
    })

    const sign = (claims: { iss: string; aud: string; sub?: string; expSeconds?: number }) => {
        let jwt = new SignJWT({}).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setIssuer(claims.iss).setAudience(claims.aud).setIssuedAt()
        if (claims.sub) jwt = jwt.setSubject(claims.sub)
        return jwt.setExpirationTime(claims.expSeconds ?? Math.floor(Date.now() / 1000) + 600).sign(privateKey)
    }

    it('accepts a token for this project and returns the uid', async () => {
        const verify = firebaseTokenVerifier('scholarsync-test', createLocalJWKSet({ keys: [jwk] }))
        const token = await sign({ iss: 'https://securetoken.google.com/scholarsync-test', aud: 'scholarsync-test', sub: 'uid-42' })
        await expect(verify(token)).resolves.toBe('uid-42')
    })

    it('rejects tokens for another project, expired tokens and tokens without a subject', async () => {
        const verify = firebaseTokenVerifier('scholarsync-test', createLocalJWKSet({ keys: [jwk] }))
        const other = await sign({ iss: 'https://securetoken.google.com/other', aud: 'other', sub: 'x' })
        const expired = await sign({ iss: 'https://securetoken.google.com/scholarsync-test', aud: 'scholarsync-test', sub: 'x', expSeconds: 1000 })
        const noSub = await sign({ iss: 'https://securetoken.google.com/scholarsync-test', aud: 'scholarsync-test' })
        await expect(verify(other)).rejects.toThrow()
        await expect(verify(expired)).rejects.toThrow()
        await expect(verify(noSub)).rejects.toThrow()
    })
})
