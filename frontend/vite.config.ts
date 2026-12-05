import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const { API_PROXY_TARGET = 'http://127.0.0.1:8080' } = loadEnv(mode, process.cwd(), '')

  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        '/api': { target: API_PROXY_TARGET, changeOrigin: true, ws: true },
        '/health': { target: API_PROXY_TARGET, changeOrigin: true },
      },
    },
  }
})
