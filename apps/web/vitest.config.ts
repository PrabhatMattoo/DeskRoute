import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

/** Node rather than jsdom: the design-token contract reads `index.css` off disk
 *  and resolves it, and a browser reports `lch()` back verbatim. */
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    globals: true,
    name: 'web',
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
})
