import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

const AWS_API_TARGET = 'https://sa4d6675qi.execute-api.eu-north-1.amazonaws.com/beta';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': {
        target: AWS_API_TARGET,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
  preview: {
    proxy: {
      '/api': {
        target: AWS_API_TARGET,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    globals: true,
  },
});
