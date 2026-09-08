import { cpSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import { mergeConfig } from 'vite';

import { rendererConfig } from './vite.config';

function copySidecarsPlugin() {
  return {
    name: 'copy-sidecars-to-dist',
    closeBundle() {
      const src = resolve(__dirname, 'src/sidecars');
      const dest = resolve(__dirname, 'dist/sidecars');
      if (existsSync(src)) {
        cpSync(src, dest, { recursive: true });
      }
    }
  };
}

export default defineConfig({
  main: {
    // @tonejs/midi ships a minified UMD `main`, so Node's ESM loader cannot see
    // its named exports. Bundle it instead of leaving it as a bare import.
    plugins: [externalizeDepsPlugin({ exclude: ['@tonejs/midi'] }), copySidecarsPlugin()],
    resolve: {
      alias: {
        '@lib': resolve(__dirname, 'src/lib')
      }
    },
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
    assetsInclude: ['**/*.sf2', '**/*.sf3', '**/*.sfz', '**/*.wav'],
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
