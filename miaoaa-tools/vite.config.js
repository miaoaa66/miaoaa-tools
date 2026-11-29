import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'

// https://vite.dev/config/
export default defineConfig({
  // 相对路径：使构建产物可被 VSCode Webview 通过 <base> 加载
  base: './',
  plugins: [
    vue(),
    vueDevTools(),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: true,
    port: 7011,
  },
  optimizeDeps: {
    // pdfjs 是单文件大 ESM，预打包只会拖慢冷启动并可能产生两份实例
    exclude: ['pdfjs-dist'],
  },
  build: {
    // pdfjs 主包约 500KB，属预期体量，避免无意义的 chunk 体积告警
    chunkSizeWarningLimit: 1200,
  },
})
