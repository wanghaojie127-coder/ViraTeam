import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { createApi } from './server/api.mjs'
export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), 'VIRA_'), ...process.env }
  const attach = (server) => {
    const api = createApi({ env })
    server.middlewares.use(api.handle)
    server.httpServer?.once('close', api.close)
  }
  return {
    build: { outDir: 'dist/client', chunkSizeWarningLimit: 580 },
    optimizeDeps: { include: ['react', 'react-dom/client'] },
    server: {
      host: '127.0.0.1',
      port: 5188,
      fs: {
        deny: [
          '.env',
          '.env.*',
          '**/*.{crt,pem,sqlite,sqlite-*,db}',
          '**/.git/**',
          '**/.data/**',
          '**/server/**',
        ],
      },
      watch: { ignored: ['**/.data/**'] },
    },
    preview: { host: '127.0.0.1', port: 4188 },
    plugins: [
      react(),
      { name: 'virateam-api', configureServer: attach, configurePreviewServer: attach },
    ],
  }
})
