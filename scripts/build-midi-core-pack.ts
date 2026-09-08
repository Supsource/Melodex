#!/usr/bin/env node
/**
 * Deterministic midi-core pack builder.
 *
 *   npx vite-node scripts/build-midi-core-pack.ts --out content/midi-core/v1
 *   npx vite-node scripts/build-midi-core-pack.ts --fixture --out tests/fixtures/midi-core
 */
import { writeMidiCorePack } from './lib/buildMidiCorePack';

function argValue(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  if (index < 0 || index + 1 >= args.length) {
    return undefined;
  }
  return args[index + 1];
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const out = argValue(args, '--out') ?? 'content/midi-core/v2';
  const fixture = args.includes('--fixture');
  const manifest = await writeMidiCorePack(out, { limit: fixture ? 12 : 1600, fixture });
  const counts = manifest.clips.reduce<Record<string, number>>((acc, clip) => {
    acc[clip.category] = (acc[clip.category] ?? 0) + 1;
    return acc;
  }, {});
  console.log(`Wrote ${manifest.clipCount} clips to ${out}`);
  console.log(`sha256 ${manifest.sha256}`);
  console.log(counts);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
