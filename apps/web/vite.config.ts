import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Google sends the owner back to this exact port, so taking the next free one would break it.
  server: { port: 5173, strictPort: true, proxy: { '/api': 'http://localhost:8080' } },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@receptionist/shared': path.resolve(
        __dirname,
        '../../packages/shared/src/index.ts',
      ),
    },
  },
})
