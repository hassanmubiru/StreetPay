import { defineConfig } from 'vite';
import { resolve } from 'path';

// StreetUI source directory (using source files directly — no build required)
const STREETUI = '/home/error51/streetui/packages';

export default defineConfig({
  root: '.',
  build: { outDir: 'dist' },
  resolve: {
    alias: {
      '@streetpay/shared': resolve(__dirname, '../../packages/shared/src/index.ts'),
      '@streetui/core': resolve(STREETUI, 'core/src/index.ts'),
      '@streetui/reactivity': resolve(STREETUI, 'reactivity/src/index.ts'),
      '@streetui/renderer': resolve(STREETUI, 'renderer/src/index.ts'),
      '@streetui/renderer-dom': resolve(STREETUI, 'renderer-dom/src/index.ts'),
      '@streetui/runtime': resolve(STREETUI, 'runtime/src/index.ts'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
  optimizeDeps: {
    include: ['ethers'],
  },
});
