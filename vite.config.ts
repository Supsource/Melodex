import { resolve } from 'node:path';

import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type UserConfig } from 'vite';

export const rendererConfig: UserConfig = {
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src/renderer'),
      '@common': resolve(__dirname, 'src/common'),
      '@services': resolve(__dirname, 'src/services')
    }
  },
  css: {
    devSourcemap: true
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    watch: {
      ignored: ['**/dist/**', '**/release/**']
    }
  },
  clearScreen: false
};

export default defineConfig(rendererConfig);
