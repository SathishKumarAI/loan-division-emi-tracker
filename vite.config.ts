/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import path from 'node:path'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // Installable + works with no network. The app is local-first already —
    // the service worker is what makes that true on a train as well as in
    // theory. `autoUpdate` because there is no server-side state a stale
    // client could corrupt: the newest bundle always wins on next load.
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons.svg'],
      manifest: {
        name: 'Loan Division & EMI Tracker',
        short_name: 'Loan Tracker',
        description:
          'One bank loan divided among several people — reducing-balance EMI on a shared variable-rate timeline, with the working shown.',
        theme_color: '#1e66f5',
        background_color: '#eff1f5',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        lang: 'en-IN',
        categories: ['finance', 'productivity'],
        icons: [
          // One scalable icon rather than a PNG ladder: the mark is a glyph,
          // and every browser that can install a PWA renders SVG icons.
          { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' },
        ],
      },
      workbox: {
        // pdf.js's worker and the lazy export chunks are well over the 2 MB
        // default, and an offline app that cannot open its own PDF import is
        // not offline.
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html,svg,woff2}'],
        cleanupOutdatedCaches: true,
      },
      devOptions: { enabled: false },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    // `*.localcheck.ts` deliberately falls outside this glob: those suites run
    // against the real (private, gitignored) loan documents. Opt in with
    // `npm run test:local`.
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
  },
})
