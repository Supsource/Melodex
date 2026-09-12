import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';

import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin, type UserConfig } from 'vite';

const VIRTUAL_WORKLET_ID = '\0bundled-worklet.js';

function audioWorkletPlugin(): Plugin {
  let bundledModule: string | null = null;
  const workletEntry = resolve(__dirname, 'src/renderer/audio/spessasynth-worklet.js');
  const workletFill = resolve(__dirname, 'src/renderer/audio/workletOutputFill.js');
  const workletTimeline = resolve(__dirname, 'src/renderer/audio/soundfontMidiTimeline.js');

  return {
    name: 'audio-worklet-bundler',
    enforce: 'pre' as const,
    configureServer(server) {
      const invalidate = () => {
        bundledModule = null;
        const mod = server.moduleGraph.getModuleById(VIRTUAL_WORKLET_ID);
        if (mod) {
          void server.reloadModule(mod);
        }
      };
      server.watcher.add([workletEntry, workletFill, workletTimeline]);
      server.watcher.on('change', (file) => {
        if (file === workletEntry || file === workletFill || file === workletTimeline) {
          invalidate();
        }
      });
    },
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

      this.addWatchFile(workletEntry);
      this.addWatchFile(workletFill);
      this.addWatchFile(workletTimeline);

      if (bundledModule) {
        return bundledModule;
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
          input: workletEntry,
          external: [],
          plugins: [virtualSpessasynthCore]
        });

        const { output } = await build.generate({
          format: 'es',
          inlineDynamicImports: true
        });
        await build.close();

        const firstOutput = output[0];
        const code = 'code' in firstOutput ? firstOutput.code : '';
        bundledModule = `export default ${JSON.stringify(code)};`;
        return bundledModule;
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
