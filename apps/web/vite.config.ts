import { localDemo } from './vite-plugins/localDemo'
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { moongladeDocsPlugin } from './vite-plugins/moongladeDocsPlugin'

export default defineConfig({
  plugins: [localDemo(), tailwindcss(), react(), moongladeDocsPlugin()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (/(^|[\\/])(wagmi|viem|@wagmi|@rainbow-me|@tanstack[\\/]react-query)([\\/]|@)/.test(id)) {
            return 'vendor-web3'
          }
          if (/(^|[\\/])(motion|framer-motion)([\\/]|@)/.test(id)) {
            return 'vendor-motion'
          }
          return undefined
        },
      },
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    fs: {
      allow: [path.resolve(__dirname, '../..')],
    },
  },
  preview: { host: '0.0.0.0', port: 4173 },
})
