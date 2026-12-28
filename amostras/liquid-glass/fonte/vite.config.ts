import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Tudo vira um único index.html, com fonte, estilo e código dentro.
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  plugins: [react(), tailwindcss(), viteSingleFile()],
  build: { target: 'es2022', assetsInlineLimit: 1e8, cssCodeSplit: false },
})
