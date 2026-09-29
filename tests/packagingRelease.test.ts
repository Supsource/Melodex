import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

interface BuilderTarget {
  target?: string;
  arch?: string[];
}

interface PackageJson {
  version: string;
  build?: {
    extraResources?: Array<{ from?: string; to?: string }>;
    files?: string[];
    afterPack?: string;
    afterSign?: string;
    asarUnpack?: string[];
    mac?: {
      target?: BuilderTarget[] | string[];
      identity?: string | null;
      hardenedRuntime?: boolean;
      entitlements?: string;
      entitlementsInherit?: string;
    };
    win?: { target?: BuilderTarget[] | string[] };
  };
}

function asTargets(value: unknown): BuilderTarget[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map((entry) => (typeof entry === 'string' ? { target: entry } : (entry as BuilderTarget)));
}

describe('v1.1.0 packaging release config', () => {
  const root = process.cwd();
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as PackageJson;
  const extra = JSON.stringify(pkg.build?.extraResources ?? []);
  const files = pkg.build?.files ?? [];

  it('is version 1.1.0', () => {
    expect(pkg.version).toBe('1.1.0');
  });

  it('does not ship .env or Python sidecars', () => {
    expect(extra).not.toContain('".env"');
    expect(extra).not.toContain('src/sidecars');
    expect(extra).not.toContain('sidecars');
  });

  it('bundles the default SoundFont and tracked runtime assets', () => {
    expect(existsSync(join(root, 'assets/soundfonts/MuseScore_General.sf3'))).toBe(true);
    expect(extra).toContain('MuseScore_General.sf3');
    expect(extra).toContain('assets/samples');
    expect(extra).toContain('assets/impulses');
    expect(extra).toContain('assets/synth-presets');
    expect(extra).not.toMatch(/\.sf2/);
  });

  it('excludes ffmpeg-static and built Python sidecars from the packaged app', () => {
    expect(files).toContain('!**/node_modules/ffmpeg-static/**');
    expect(files).toContain('!dist/sidecars/**');
    const ffmpegSrc = readFileSync(join(root, 'src/services/exportFfmpeg.ts'), 'utf8');
    expect(ffmpegSrc).not.toMatch(/from ['"]ffmpeg-static['"]/);
    expect(ffmpegSrc).toContain("requireFfmpegStatic('ffmpeg-static')");
  });

  it('targets macOS Apple Silicon DMG+ZIP and Windows x64 NSIS+ZIP', () => {
    const mac = asTargets(pkg.build?.mac?.target);
    expect(mac.map((entry) => entry.target).sort()).toEqual(['dmg', 'zip']);
    expect(mac.every((entry) => JSON.stringify(entry.arch) === JSON.stringify(['arm64']))).toBe(true);

    const win = asTargets(pkg.build?.win?.target);
    expect(win.map((entry) => entry.target).sort()).toEqual(['nsis', 'zip']);
    expect(win.every((entry) => JSON.stringify(entry.arch) === JSON.stringify(['x64']))).toBe(true);
  });

  it('does not skip macOS bundle signing', () => {
    expect(pkg.build?.mac?.identity).not.toBe(null);
    expect(pkg.build?.mac?.hardenedRuntime).toBe(true);
    expect(pkg.build?.mac?.entitlements).toBe('build/entitlements.mac.plist');
    expect(pkg.build?.mac?.entitlementsInherit).toBe('build/entitlements.mac.plist');
    expect(pkg.build?.afterSign).toBe('scripts/afterMacSign.cjs');
    expect(pkg.build?.afterPack).toBe('scripts/afterPack.cjs');
    expect(pkg.build?.asarUnpack).toEqual(['**/*.node']);
    expect(existsSync(join(root, 'build/entitlements.mac.plist'))).toBe(true);
    expect(existsSync(join(root, 'scripts/afterMacSign.cjs'))).toBe(true);
    expect(existsSync(join(root, 'scripts/afterPack.cjs'))).toBe(true);
  });

  it('routes packaged Cloud AI through the authenticated Go proxy', () => {
    const ipc = readFileSync(join(root, 'src/main/ipcHandlers.ts'), 'utf8');
    expect(ipc).not.toMatch(/new Error\('planner_unavailable'\)/);
    expect(ipc).not.toMatch(/new Error\('copilot_unavailable'\)/);
    expect(ipc).toContain('PACKAGED_CLOUD_AI_SIGN_IN');
    // The old `requireCloud: app.isPackaged` option was a parameter to the
    // now-deleted `interpretPrompt` interpreter. The equivalent (and
    // stricter) runtime guard now lives on the surviving AI handlers
    // (`handleCopilotRound`, `handlePlanMusicalEdit`) as an explicit
    // packaged-build check that fails closed when Airouter isn't
    // configured.
    expect(ipc).toMatch(/if \(app\.isPackaged && !isAirouterConfigured\(\)\)/);
    expect(ipc).toContain('PACKAGED_TANSEN_UNAVAILABLE');
    expect(ipc).toContain('PACKAGED_PLUGINS_UNAVAILABLE');
    expect(ipc).toContain('PACKAGED_REMIX_UNAVAILABLE');

    const transport = readFileSync(join(root, 'src/main/services/airouterTransport.ts'), 'utf8');
    expect(transport).toContain('/v1/ai');
    expect(transport).toContain('getToken()');
    expect(transport).not.toMatch(/AIROUTER_API_KEY/);

    const extraEnv = readFileSync(join(root, 'electron/main.ts'), 'utf8');
    expect(extraEnv).toContain('installPackagedAirouterTransport');
    expect(extraEnv).toMatch(/if \(!app\.isPackaged\) \{[\s\S]*dotenv\.config/);
    expect(extraEnv).toContain('if (!app.isPackaged && DEV_SERVER_URL)');
    expect(extraEnv).toContain('window.loadFile(RENDERER_INDEX_PATH)');
    expect(extraEnv).not.toMatch(/AIROUTER_API_KEY/);

    const proxy = readFileSync(join(root, 'backend/internal/httpapi/ai_proxy.go'), 'utf8');
    expect(proxy).not.toMatch(/generations/);
    expect(proxy).toContain('FlushInterval');
    expect(proxy).toContain('MaxBytesReader');
    expect(proxy).toContain('req.Header.Del("Authorization")');
  });
});
