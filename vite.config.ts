/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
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
