import { defineConfig } from 'vite';
import { pwaOfflinePlugin } from './scripts/pwa-offline.mjs';

export default defineConfig({
  base: './',
  plugins: [pwaOfflinePlugin()],
  build: {
    manifest: true,
    target: 'es2020',
    sourcemap: false,
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
  },
});
