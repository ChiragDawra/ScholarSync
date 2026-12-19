/**
 * Vercel serverless function: POST /api/claude
 * Env (server-side only, never VITE_-prefixed): ANTHROPIC_API_KEY,
 * FIREBASE_PROJECT_ID (falls back to VITE_FIREBASE_PROJECT_ID), ANTHROPIC_MODEL (optional).
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import { firebaseTokenVerifier, handleClaudeRequest, readConfig } from '../server/claudeProxy'

type VercelRequest = IncomingMessage & { body?: unknown }

export default async function handler(req: VercelRequest, res: ServerResponse) {
    const config = readConfig(process.env)
    const result = await handleClaudeRequest(
        { method: req.method, authorization: req.headers.authorization, body: req.body },
        config,
        { verifyIdToken: firebaseTokenVerifier(config.firebaseProjectId), fetch, now: Date.now },
    )
    res.statusCode = result.status
    res.setHeader('content-type', 'application/json')
    res.setHeader('cache-control', 'no-store')
    res.end(JSON.stringify(result.body))
}
