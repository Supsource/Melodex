import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';

import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin, type UserConfig } from 'vite';

const VIRTUAL_WORKLET_ID = '\0bundled-worklet.js';

function audioWorkletPlugin(): Plugin {
  let bundledCode: string | null = null;

  return {
    name: 'audio-worklet-bundler',
    enforce: 'pre' as const,
    resolveId(id: string) {
      if (id === VIRTUAL_WORKLET_ID || id === 'bundled-worklet.js') {
        return VIRTUAL_WORKLET_ID;
      }
      return null;
    },
    async load(id: string) {
      if (id !== VIRTUAL_WORKLET_ID) {
        return null;
      }

      if (bundledCode) {
        return bundledCode;
      }

      try {
        const rollup = await import('rollup');
        const spessasynthCorePath = resolve(__dirname, 'node_modules/spessasynth_core/dist/index.js');
        const spessasynthCoreCode = readFileSync(spessasynthCorePath, 'utf-8');

        const virtualSpessasynthCore = {
          name: 'virtual-spessasynth-core',
          resolveId(source: string) {
            if (source === 'spessasynth_core') {
              return '\0spessasynth_core';
            }
            return null;
          },
          load(id: string) {
            if (id !== '\0spessasynth_core') {
              return null;
            }
            return spessasynthCoreCode;
          }
        };

        const build = await rollup.rollup({
          input: resolve(__dirname, 'src/renderer/audio/spessasynth-worklet.js'),
          external: [],
          plugins: [virtualSpessasynthCore]
        });

        const { output } = await build.generate({
          format: 'es',
          inlineDynamicImports: true
        });
        await build.close();

        const firstOutput = output[0];
        if ('code' in firstOutput) {
          bundledCode = firstOutput.code;
        } else {
          bundledCode = '';
        }
        return `export default ${JSON.stringify(bundledCode)};`;
      } catch (error) {
        console.error('[Worklet Plugin] Failed to bundle worklet:', error);
        return null;
      }
    }
  };
}

export const rendererConfig: UserConfig = {
  plugins: [react(), tailwindcss(), audioWorkletPlugin()],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src/renderer'),
      '@common': resolve(__dirname, 'src/common'),
      '@services': resolve(__dirname, 'src/services'),
      '@lib': resolve(__dirname, 'src/lib')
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
