import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'node:url';

// 开发 / 预览时把同源 /ws 与 /health 转发到本地局域网服务器（默认 8080）
const serverProxy = {
  '/ws': { target: 'ws://127.0.0.1:8080', ws: true, changeOrigin: true },
  '/health': { target: 'http://127.0.0.1:8080', changeOrigin: true },
};

export default defineConfig({
  base: './',
  resolve: {
    alias: {
      '@shared': fileURLToPath(new URL('./shared', import.meta.url)),
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: true,
    port: 5173,
    proxy: serverProxy,
  },
  preview: {
    host: true,
    port: 4173,
    proxy: serverProxy,
  },
  build: {
    outDir: 'dist',
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
  },
});
