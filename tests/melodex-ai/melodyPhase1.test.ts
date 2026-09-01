import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';

import { resolveProducerBrainPython } from '../../src/services/producerBrainResolve';
import { corpusDocumentToMusicProject } from '../../src/melodex-ai/studio-bridge';
import { buildProducerBrainReport } from '../../src/melodex-ai/producer-brain-report';
import type { CorpusDocument } from '../../src/melodex-ai/corpus';

const ROOT = join(__dirname, '..', '..');

function runSidecar(
  pythonPath: string,
  scriptPath: string,
  payload: unknown,
  timeoutMs = 120_000,
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const proc = spawn(pythonPath, [scriptPath], {
      cwd: ROOT,
      env: { ...process.env, PYTHONUNBUFFERED: '1' },
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      proc.kill('SIGTERM');
      reject(new Error('sidecar timeout'));
    }, timeoutMs);
    proc.stdout.on('data', (c: Buffer) => {
      stdout += c.toString();
    });
    proc.stderr.on('data', (c: Buffer) => {
      stderr += c.toString();
    });
    proc.on('error', reject);
    proc.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
    proc.stdin.write(JSON.stringify(payload));
    proc.stdin.end();
  });
}

describe('Milestone 17 Phase 1 — model-driven melody', () => {
  it('report surfaces Melody Source from corpus extensions', () => {
    const report = buildProducerBrainReport({
      source: 'pfm',
      melodySource: 'model_generated',
      corpusDocument: {
        extensions: {
          projectFoundation: { melodySource: 'model_generated' },
        },
        tracks: [],
        clips: [],
        timeline: { ppq: 480, tempoSpans: [], meterSpans: [], regions: [] },
        harmony: { spans: [] },
        automation: [],
        relationships: [],
        schema: {
          corpusSchemaVersion: '1.0.0',
          knowledgeSchemaVersion: '2.0.0',
        },
        id: 'doc.test' as never,
        metadata: { title: 't' },
        provenance: { source: 'test' },
      } as unknown as CorpusDocument,
    });
    expect(report.melodySource).toBe('model_generated');
  });

  it('maps generationSource tansen onto report.source', () => {
    const report = buildProducerBrainReport({
      source: 'tansen',
      melodySource: 'model_generated',
      bassFromModel: true,
      device: 'cpu',
      checkpoint: 'remote/unavailable',
    });
    expect(report.source).toBe('tansen');
    expect(report.bassFromModel).toBe(true);
    expect(report.device).toBe('cpu');
    expect(report.checkpoint).toBe('remote/unavailable');
  });

  it(
    'live sidecar: model melody + rule drums/bass/chords/pads',
    async () => {
      const { pythonPath, source } = resolveProducerBrainPython(ROOT);
      const checkpoint = join(
        ROOT,
        'training',
        'fixtures',
        'project_foundation_smoke',
        'checkpoints',
        'last.pt',
      );
      const script = join(
        ROOT,
        'src',
        'sidecars',
        'projectFoundation',
        'generate.py',
      );
      if (!existsSync(pythonPath) && source === 'system') {
        console.warn('skip: training/.venv missing');
        return;
      }
      if (!existsSync(checkpoint) || !existsSync(script)) {
        console.warn('skip: smoke checkpoint or sidecar missing');
        return;
      }

      const plan = {
        schemaVersion: '1.0.0',
        prompt: 'synthwave with a melodic lead',
        genre: 'synthwave',
        mood: 'energetic',
        tempoBpm: 110,
        key: 'F minor',
        bars: 8,
        energy: 0.75,
        structure: [
          { section: 'intro', bars: 2 },
          { section: 'verse', bars: 6 },
        ],
        harmony: {
          progression: ['Fm', 'Db', 'Eb', 'Cm'],
          rhythmPattern: 'driving',
        },
        tracks: [
          { type: 'drums' },
          { type: 'bass' },
          { type: 'chords' },
          { type: 'pads' },
          { type: 'melody' },
        ],
      };

      const { stdout, stderr } = await runSidecar(pythonPath, script, {
        productionPlan: plan,
        checkpoint,
        vocab_size: 512,
      });

      expect(stderr).toMatch(/Melody Source:/);
      const parsed = JSON.parse(stdout) as {
        ok: boolean;
        error?: string;
        document?: Record<string, unknown>;
        metrics?: {
          melodySource?: string;
          trackCount: number;
          noteCount: number;
        };
      };
      expect(parsed.ok, parsed.error ?? 'sidecar failed').toBe(true);
      expect(parsed.document).toBeTruthy();

      const pf = (
        (parsed.document as { extensions?: { projectFoundation?: Record<string, unknown> } })
          .extensions?.projectFoundation ?? {}
      ) as Record<string, unknown>;

      expect(pf.melodySource).toBe('model_generated');
      expect(parsed.metrics?.melodySource).toBe('model_generated');
      expect(stderr).toMatch(/Melody Source: Model Generated/);

      const tracks = (parsed.document as { tracks: { role: string; name: string }[] })
        .tracks;
      const roles = tracks.map((t) => t.role);
      expect(roles).toEqual(
        expect.arrayContaining([
          'role.drums',
          'role.bass',
          'role.harmony',
          'role.pad',
          'role.lead',
        ]),
      );

      const music = corpusDocumentToMusicProject(parsed.document as never);
      const lead = music.tracks.find((t) => t.type === 'lead' || t.role === 'lead');
      expect(lead).toBeTruthy();
      const leadNotes = (lead!.clips ?? []).flatMap((c) => c.notes ?? []);
      expect(leadNotes.length).toBeGreaterThan(0);
      expect(leadNotes.every((n) => n.durationTicks > 0)).toBe(true);
      expect(leadNotes.every((n) => n.pitch >= 0 && n.pitch <= 127)).toBe(true);

      const report = buildProducerBrainReport({
        source: 'pfm',
        corpusDocument: parsed.document as never,
        project: music,
        melodySource: String(pf.melodySource),
      });
      expect(report.melodySource).toBe('model_generated');
    },
    120_000,
  );
});
