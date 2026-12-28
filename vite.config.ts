import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { api } from './server/api.ts'

export default defineConfig({
  plugins: [react(), api()],
  server: { port: 5180, strictPort: true, watch: { ignored: ['**/data/**', '**/builds/**'] } },
  // The scan for packages would otherwise also find pages in other folders, such as apps an older version wrote.
  optimizeDeps: { entries: ['index.html'] },
})
