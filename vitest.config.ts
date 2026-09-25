import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(root, './src/renderer'),
      '@common': path.resolve(root, './src/common'),
      '@services': path.resolve(root, './src/services'),
      '@lib': path.resolve(root, './src/lib'),
      'bundled-worklet.js': path.resolve(root, './tests/stubs/bundled-worklet.js')
    }
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx', 'src/**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/dist/**'],
    globals: true
  }
});