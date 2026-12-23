import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { api } from './server/api.ts'

export default defineConfig({
  plugins: [react(), api()],
  server: { port: 5180, strictPort: true, watch: { ignored: ['**/data/**', '**/builds/**'] } },
  // Apps the build step writes are not part of this one.
  optimizeDeps: { entries: ['index.html'] },
})
