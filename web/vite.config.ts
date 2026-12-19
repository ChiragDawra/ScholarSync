import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import path from 'path'
import { firebaseTokenVerifier, handleClaudeRequest, readConfig } from './server/claudeProxy'

/** Serves POST /api/claude in dev with the same handler as the Vercel function. */
function claudeDevApi(env: Record<string, string>): Plugin {
  return {
    name: 'scholarsync-claude-dev-api',
    configureServer(server) {
      const config = readConfig(env)
      const verifyIdToken = firebaseTokenVerifier(config.firebaseProjectId)
      server.middlewares.use('/api/claude', async (req, res) => {
        const chunks: Buffer[] = []
        for await (const chunk of req) chunks.push(chunk as Buffer)
        const result = await handleClaudeRequest(
          { method: req.method, authorization: req.headers.authorization, body: Buffer.concat(chunks).toString('utf8') },
          config,
          { verifyIdToken, fetch, now: Date.now },
        )
        res.statusCode = result.status
        res.setHeader('content-type', 'application/json')
        res.end(JSON.stringify(result.body))
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [
      claudeDevApi(env),
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
        manifest: {
          name: 'ScholarSync — Your Academic OS',
          short_name: 'ScholarSync',
          description:
            'Track exams, crush assignments, build streaks, and let AI plan your study schedule.',
          theme_color: '#0D0D14',
          background_color: '#0D0D14',
          display: 'standalone',
          orientation: 'portrait',
          scope: '/',
          start_url: '/dashboard',
          categories: ['education', 'productivity'],
          icons: [
            { src: '/pwa-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/pwa-512.png', sizes: '512x512', type: 'image/png' },
            {
              src: '/pwa-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
          // hero-bg.mp4 is ~MBs of landing-page decoration; precaching it would
          // blow the install budget on mobile data for no offline benefit.
          globIgnores: ['**/hero-bg.mp4', '**/hero-frames/**'],
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//],
          // Only fonts are runtime-cached. Firestore and Identity Toolkit must
          // always hit the network — a cached auth or profile response could
          // serve stale or cross-account data.
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts',
                expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
          ],
        },
        devOptions: { enabled: false },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
        '@shared': path.resolve(__dirname, '../shared'),
      },
      dedupe: ['react', 'react-dom', 'firebase'],
    },
    server: {
      fs: {
        allow: [path.resolve(__dirname, '.'), path.resolve(__dirname, '../shared')],
      },
    },
    optimizeDeps: {
      include: ['firebase/app', 'firebase/auth', 'firebase/firestore'],
    },
  }
})
