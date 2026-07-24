/// <reference types="vitest/config" />
/**
 * Opt-in suites that run against the real loan documents.
 *
 * Those documents are personal financial data and are gitignored, so the
 * committed suites use synthetic fixtures. These run the same code against the
 * real thing locally:
 *
 *   pdftotext -layout "docs/ref_files/<report>.pdf" /tmp/chart.txt
 *   BANK_SCHEDULE_TXT=/tmp/chart.txt npm run test:local
 */
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.localcheck.ts'],
  },
})
