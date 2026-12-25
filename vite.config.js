import { defineConfig } from 'vite'
import models from './vite-models.js'

export default defineConfig({
  // A missing model must answer 404, not index.html, so the game can fall back to its stand-in.
  appType: 'mpa',
  base: './',
  plugins: [models()],
  server: { port: 4190, strictPort: true, host: true, watch: { ignored: ['**/build/**', '**/blender/**'] } },
  preview: { port: 4190, strictPort: true, host: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
})
