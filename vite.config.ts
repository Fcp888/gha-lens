import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  build: {
    rolldownOptions: {
      onLog(level, log, handler) {
        // React Server Component boundaries have no meaning in this browser-only bundle.
        if (log.code === 'MODULE_LEVEL_DIRECTIVE' && log.message.includes('use client') && log.message.includes('lucide-react')) return
        handler(level, log)
      }
    }
  },
  plugins: [{
    name: 'offline-policy',
    apply: 'build',
    transformIndexHtml() {
      return [{ tag: 'meta', attrs: {
        'http-equiv': 'Content-Security-Policy',
        content: "default-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"
      }, injectTo: 'head-prepend' }]
    }
  }]
})
