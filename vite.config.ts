import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';

import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin, type UserConfig } from 'vite';

const WORKLET_MODULES: Record<string, { virtual: string; input: string; injectSpessasynth?: boolean }> = {
  'bundled-worklet.js': {
    virtual: '\0bundled-worklet.js',
    input: resolve(__dirname, 'src/renderer/audio/spessasynth-worklet.js'),
    injectSpessasynth: true
  },
  'bundled-sfz-worklet.js': {
    virtual: '\0bundled-sfz-worklet.js',
    input: resolve(__dirname, 'src/renderer/audio/sfz-worklet.js')
  }
};

function audioWorkletPlugin(): Plugin {
  const bundledCode = new Map<string, string>();

  return {
    name: 'audio-worklet-bundler',
    enforce: 'pre' as const,
    resolveId(id: string) {
      const entry = WORKLET_MODULES[id];
      if (entry) {
        return entry.virtual;
      }
      return null;
    },
    async load(id: string) {
      const entry = Object.values(WORKLET_MODULES).find((item) => item.virtual === id);
      if (!entry) {
        return null;
      }

      const cached = bundledCode.get(id);
      if (cached) {
        return cached;
      }

      try {
        const rollup = await import('rollup');
        const plugins = [];
        if (entry.injectSpessasynth) {
          const spessasynthCorePath = resolve(__dirname, 'node_modules/spessasynth_core/dist/index.js');
          const spessasynthCoreCode = readFileSync(spessasynthCorePath, 'utf-8');
          plugins.push({
            name: 'virtual-spessasynth-core',
            resolveId(source: string) {
              if (source === 'spessasynth_core') {
                return '\0spessasynth_core';
              }
              return null;
            },
            load(moduleId: string) {
              if (moduleId !== '\0spessasynth_core') {
                return null;
              }
              return spessasynthCoreCode;
            }
          });
        }

        const build = await rollup.rollup({
          input: entry.input,
          external: [],
          plugins
        });

        const { output } = await build.generate({
          format: 'es',
          inlineDynamicImports: true
        });
        await build.close();

        const firstOutput = output[0];
        const code = 'code' in firstOutput ? firstOutput.code : '';
        const moduleSource = `export default ${JSON.stringify(code)};`;
        bundledCode.set(id, moduleSource);
        return moduleSource;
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
