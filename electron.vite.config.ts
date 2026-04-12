import { resolve } from 'node:path';

import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import { mergeConfig } from 'vite';

import { rendererConfig } from './vite.config';

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'electron/main.ts')
        }
      },
      outDir: 'dist/main',
      sourcemap: true
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'electron/preload.ts')
        }
      },
      outDir: 'dist/preload',
      sourcemap: 'inline'
    }
  },
  renderer: mergeConfig(rendererConfig, {
    root: resolve(__dirname),
    base: "./",
    publicDir: resolve(__dirname, 'assets'),
    assetsInclude: ['**/*.sf2', '**/*.sf3'],
    optimizeDeps: {
      include: ['spessasynth_core']
    },
    build: {
      outDir: 'dist/renderer',
      rollupOptions: {
        input: {
          app: resolve(__dirname, 'index.html'),
          export: resolve(__dirname, 'export.html')
        }
      }
    }
  })
});
