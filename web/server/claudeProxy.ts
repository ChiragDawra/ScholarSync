/**
 * Server-side proxy for the AI Study Coach.
 *
 * The browser never sees the Anthropic key. Every request must carry a valid
 * Firebase ID token, is rate-limited per user, and can only choose the prompt
 * text: the model, token limit and API version are fixed here, so the
 * endpoint can't be used as a general-purpose Claude relay.
 *
 * Shared by the Vercel function (api/claude.ts) and the Vite dev server.
 */
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'

export const MAX_MESSAGE_CHARS = 2000
export const MAX_SYSTEM_CHARS = 8000
export const MAX_TOKENS = 1024
export const RATE_LIMIT_PER_HOUR = 30

export interface ProxyConfig {
    anthropicApiKey: string
    firebaseProjectId: string
    model: string
}

export interface ProxyDeps {
    /** Returns the Firebase uid for a valid ID token, or throws. */
    verifyIdToken: (token: string) => Promise<string>
    fetch: typeof fetch
    now: () => number
}

export interface ProxyResult {
    status: number
    body: Record<string, unknown>
}

export function readConfig(env: Record<string, string | undefined>): ProxyConfig {
    return {
        anthropicApiKey: env.ANTHROPIC_API_KEY ?? '',
        firebaseProjectId: env.FIREBASE_PROJECT_ID || env.VITE_FIREBASE_PROJECT_ID || '',
        model: env.ANTHROPIC_MODEL || 'claude-sonnet-5-5',
    }
}

// Google's public keys for Firebase Auth ID tokens.
const FIREBASE_JWKS_URL = new URL(
    'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com',
)
let jwks: JWTVerifyGetKey | null = null

export function firebaseTokenVerifier(projectId: string, keys?: JWTVerifyGetKey) {
    return async (token: string): Promise<string> => {
        const keySet = keys ?? (jwks ??= createRemoteJWKSet(FIREBASE_JWKS_URL))
        const { payload } = await jwtVerify(token, keySet, {
            issuer: `https://securetoken.google.com/${projectId}`,
            audience: projectId,
            algorithms: ['RS256'],
        })
        if (typeof payload.sub !== 'string' || payload.sub.length === 0) {
            throw new Error('Token has no subject')
        }
        return payload.sub
    }
}

/** Sliding one-hour window per user. Best effort: per server instance. */
export class RateLimiter {
    private hits = new Map<string, number[]>()
    constructor(private limit = RATE_LIMIT_PER_HOUR, private windowMs = 60 * 60 * 1000) {}

    allow(key: string, now: number): boolean {
        const recent = (this.hits.get(key) ?? []).filter(t => now - t < this.windowMs)
        if (recent.length >= this.limit) {
            this.hits.set(key, recent)
            return false
        }
        recent.push(now)
        this.hits.set(key, recent)
        return true
    }
}

const defaultLimiter = new RateLimiter()

export async function handleClaudeRequest(
    input: { method?: string; authorization?: string; body: unknown },
    config: ProxyConfig,
    deps: ProxyDeps,
    limiter: RateLimiter = defaultLimiter,
): Promise<ProxyResult> {
    if (input.method && input.method !== 'POST') {
        return { status: 405, body: { error: 'Use POST.' } }
    }
    if (!config.anthropicApiKey || !config.firebaseProjectId) {
        return { status: 503, body: { error: 'AI coach is not configured on this server.' } }
    }

    const match = /^Bearer\s+(.+)$/i.exec(input.authorization ?? '')
    if (!match) return { status: 401, body: { error: 'Sign in to use the AI coach.' } }
    let uid: string
    try {
        uid = await deps.verifyIdToken(match[1].trim())
    } catch {
        return { status: 401, body: { error: 'Your session has expired. Sign in again.' } }
    }

    const body = (typeof input.body === 'string' ? safeJson(input.body) : input.body) as
        | { message?: unknown; system?: unknown }
        | null
    const message = typeof body?.message === 'string' ? body.message.trim() : ''
    const system = typeof body?.system === 'string' ? body.system : ''
    if (!message) return { status: 400, body: { error: 'Message is required.' } }
    if (message.length > MAX_MESSAGE_CHARS) {
        return { status: 400, body: { error: `Message is longer than ${MAX_MESSAGE_CHARS} characters.` } }
    }
    if (system.length > MAX_SYSTEM_CHARS) {
        return { status: 400, body: { error: 'Study context is too long.' } }
    }

    if (!limiter.allow(uid, deps.now())) {
        return { status: 429, body: { error: 'You have reached the hourly AI coach limit. Try again later.' } }
    }

    let upstream: Response
    try {
        upstream = await deps.fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                'x-api-key': config.anthropicApiKey,
                'anthropic-version': '2023-06-01',
            },
            body: JSON.stringify({
                model: config.model,
                max_tokens: MAX_TOKENS,
                ...(system ? { system } : {}),
                messages: [{ role: 'user', content: message }],
            }),
        })
    } catch {
        return { status: 502, body: { error: 'Could not reach the AI service.' } }
    }

    if (!upstream.ok) {
        // Never pass upstream error bodies (which may echo request data) to the client.
        const status = upstream.status === 429 ? 429 : 502
        return { status, body: { error: status === 429 ? 'The AI service is busy. Try again shortly.' : 'The AI service returned an error.' } }
    }

    const data = (await upstream.json().catch(() => null)) as { content?: Array<{ type?: string; text?: string }> } | null
    const text = (data?.content ?? [])
        .filter(block => block?.type === 'text' && typeof block.text === 'string')
        .map(block => block.text)
        .join('\n')
        .trim()
    if (!text) return { status: 502, body: { error: 'The AI service returned an empty answer.' } }
    return { status: 200, body: { text } }
}

function safeJson(raw: string): unknown {
    try {
        return JSON.parse(raw)
    } catch {
        return null
    }
}
