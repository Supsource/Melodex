import { describe, expect, it } from 'vitest';
import { Text2MidiProvider } from '../src/services/midiGeneration/providers/text2midi';
import { MidiGenerationCapabilityError, MidiGenerationUnavailableError, MidiValidationError, type SidecarMidi, type SidecarTransport } from '../src/services/midiGeneration/types';

const midi = (over: Partial<SidecarMidi> = {}): SidecarMidi => ({
  ppq: 960, // deliberately not 480: ticks must be re-based
  tempos: [{ tick: 0, bpm: 90 }],
  timeSignatures: [{ tick: 0, numerator: 4, denominator: 4 }],
  tracks: [
    { index: 0, name: 'bass', program: 33, isDrum: false, notes: [
      { pitch: 33, startTick: 0, durationTicks: 960, velocity: 90 },
      { pitch: 36, startTick: 3840 * 2 - 10, durationTicks: 4000, velocity: 80 }, // starts in bar 2, overruns the 2-bar window
      { pitch: 40, startTick: 3840 * 9, durationTicks: 960, velocity: 80 } // outside a 2-bar window
    ] },
    { index: 1, name: 'drums', program: 0, isDrum: true, notes: [{ pitch: 36, startTick: 0, durationTicks: 100, velocity: 100 }] }
  ],
  ...over
});
const ok = (m: SidecarMidi): SidecarTransport => async () => ({ ok: true, device: 'mps', elapsedMs: 5, midi: m });
const req = { prompt: 'a bassline', tempo: 90, key: 'A minor', timeSignature: '4/4', bars: 2, mode: 'create' as const };

describe('Text2MidiProvider (technical conversion only)', () => {
  it('re-bases ticks to PPQ 480, trims to the bar window, marks drums, drops out-of-window notes', async () => {
    const r = await new Text2MidiProvider(ok(midi())).generate(req);
    expect(r.source).toBe('text2midi');
    expect(r.parts).toHaveLength(2);
    const bass = r.parts[0]!;
    expect(bass.notes).toHaveLength(2); // third note dropped
    expect(bass.notes[0]!.durationTicks).toBe(480); // 960 @ ppq960 -> 480
    const last = bass.notes[1]!;
    expect(last.startTick + last.durationTicks).toBeLessThanOrEqual(2 * 1920);
    expect(r.parts[1]!.isDrum).toBe(true);
    expect(r.parts[1]!.notes[0]!.channel).toBe(9);
  });

  it('appends structured project facts to the agent caption without rewriting it', async () => {
    let caption = '';
    const p = new Text2MidiProvider(async (q) => { caption = q.caption; return { ok: true, device: 'cpu', elapsedMs: 1, midi: midi() }; });
    await p.generate(req);
    expect(caption.startsWith('a bassline')).toBe(true);
    expect(caption).toMatch(/Key: A minor\. Time signature: 4\/4\. Tempo: 90 BPM\./);
  });

  it('rejects structurally invalid or empty MIDI, with a technical error', async () => {
    await expect(new Text2MidiProvider(ok(midi({ tracks: [] }))).generate(req)).rejects.toBeInstanceOf(MidiValidationError);
    const empty = midi({ tracks: [{ index: 0, name: '', program: 0, isDrum: false, notes: [{ pitch: 40, startTick: 99999, durationTicks: 10, velocity: 80 }] }] });
    await expect(new Text2MidiProvider(ok(empty)).generate(req)).rejects.toBeInstanceOf(MidiValidationError);
    const bad = midi({ tracks: [{ index: 0, name: '', program: 0, isDrum: false, notes: [{ pitch: 300, startTick: 0, durationTicks: 10, velocity: 80 }] }] });
    await expect(new Text2MidiProvider(ok(bad)).generate(req)).rejects.toBeInstanceOf(MidiValidationError);
  });

  it('reports "Text2MIDI is unavailable" when the sidecar fails, with no fallback', async () => {
    const down: SidecarTransport = async () => ({ ok: false, error: 'not installed' });
    await expect(new Text2MidiProvider(down).generate(req)).rejects.toThrow(/Text2MIDI is unavailable/);
    const boom: SidecarTransport = async () => { throw new Error('ECONNREFUSED'); };
    await expect(new Text2MidiProvider(boom).generate(req)).rejects.toBeInstanceOf(MidiGenerationUnavailableError);
  });

  it('refuses modes that need MIDI conditioning instead of faking an edit', async () => {
    let called = false;
    const p = new Text2MidiProvider(async () => { called = true; return { ok: true, device: 'cpu', elapsedMs: 1, midi: midi() }; });
    for (const mode of ['continue', 'variation', 'replace'] as const) {
      await expect(p.generate({ ...req, mode })).rejects.toBeInstanceOf(MidiGenerationCapabilityError);
    }
    expect(called).toBe(false);
    expect(p.capabilities.conditionsOnMidi).toBe(false);
  });

  it('reports requested vs generated tempo and bars, and relates parts in the caption', async () => {
    const p = new Text2MidiProvider(ok(midi({ tempos: [{ tick: 0, bpm: 121 }] })));
    const r = await p.generate({ ...req, details: { parts: [{ name: 'drums' }, { name: 'bass', role: 'locks with the kick' }], mood: 'x' } });
    expect(r.generation.requestedTempo).toBe(90);
    expect(r.generation.generatedTempo).toBe(121);
    expect(r.generation.requestedBars).toBe(2);
    expect(r.warnings.join(' ')).toMatch(/121 BPM/);
    expect(r.generation.caption).toMatch(/2 parts played together as one musical idea: drums, bass \(locks with the kick\)/);
    expect(r.parts[0]!.instrument).toBe('Electric Bass (finger)');
  });
});
