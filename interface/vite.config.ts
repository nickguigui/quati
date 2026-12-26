import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/** Só com `--mode simulador`: faz as vezes do Rust, para abrir a interface em um navegador comum. */
const simulador = (): Plugin => ({
  name: 'simulador',
  apply: 'serve',
  transformIndexHtml: () => [{ tag: 'script', attrs: { src: '/simulador/simulador.js' }, injectTo: 'head-prepend' }],
})

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), tailwindcss(), mode === 'simulador' && simulador()],
  // Os textos ficam em `idiomas/`, ao lado desta pasta.
  server: { fs: { allow: ['..'] } },
  build: {
    // Android WebView 111, o mais antigo que o app aceita.
    target: 'chrome111',
    // A CSP só aceita arquivos do próprio app: nada de fonte ou imagem embutida em `data:`.
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
  },
}))
