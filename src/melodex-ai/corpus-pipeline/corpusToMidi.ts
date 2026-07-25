import { Midi } from '@tonejs/midi';

import type { CorpusDocument } from '../corpus/document/types';
import {
  createKnowledgeRuntime,
  type KnowledgeRegistry,
  asInstrumentId,
} from '../knowledge';

/**
 * Decode a CorpusDocument back to MIDI bytes for manual listening previews.
 * Preserves tempo, meter, track roles (as names), note timing, and velocities.
 */
export function corpusDocumentToMidi(
  doc: CorpusDocument,
  knowledge: KnowledgeRegistry = createKnowledgeRuntime()
): Midi {
  const midi = new Midi();
  const defaultBpm =
    doc.timeline.tempoSpans.find((s) => s.startTick === 0)?.bpm ??
    doc.timeline.tempoSpans[0]?.bpm ??
    doc.timeline.defaultBpm ??
    120;
  midi.header.setTempo(defaultBpm);

  // Replace tempo map from corpus spans (preserve timing)
  const tempoSpans =
    doc.timeline.tempoSpans.length > 0
      ? doc.timeline.tempoSpans
      : [{ startTick: 0, bpm: defaultBpm }];
  (midi.header.tempos as Array<{ ticks: number; bpm: number; time?: number }>).splice(
    0,
    midi.header.tempos.length,
    ...tempoSpans.map((span) => ({
      ticks: span.startTick,
      bpm: span.bpm,
      time: 0,
    }))
  );

  const meterSpans =
    doc.timeline.meterSpans.length > 0
      ? doc.timeline.meterSpans
      : [{ startTick: 0, numerator: 4, denominator: 4 }];
  (
    midi.header.timeSignatures as Array<{
      ticks: number;
      timeSignature: number[];
      measures: number;
    }>
  ).splice(
    0,
    midi.header.timeSignatures.length,
    ...meterSpans.map((span) => ({
      ticks: span.startTick,
      timeSignature: [span.numerator ?? 4, span.denominator ?? 4],
      measures: 0,
    }))
  );

  // PPQ: @tonejs/midi uses 480 by default; rescale if needed
  const srcPpq = doc.timeline.ppq || 480;
  const dstPpq = midi.header.ppq;
  const scale = dstPpq / srcPpq;

  const sortedTracks = [...doc.tracks].sort((a, b) => a.order - b.order);

  for (const track of sortedTracks) {
    const midiTrack = midi.addTrack();
    midiTrack.name = `${track.name || String(track.id)} [${String(track.role)}]`;

    const inst = knowledge.getInstrument(asInstrumentId(String(track.instrumentId)));
    if (inst?.isPercussion) {
      // Channel 9 ⇒ percussion in @tonejs/midi (percussion flag is read-only).
      midiTrack.channel = 9;
    } else if (typeof inst?.midiProgram === 'number') {
      midiTrack.instrument.number = inst.midiProgram;
    }

    const clips = doc.clips.filter((c) => String(c.trackId) === String(track.id));
    for (const clip of clips) {
      if (clip.content.kind !== 'midi' && clip.content.kind !== 'hybrid') continue;
      for (const note of clip.content.notes) {
        const startTicks = Math.round((clip.startTick + note.startTick) * scale);
        const durationTicks = Math.max(
          1,
          Math.round(note.durationTicks * scale)
        );
        midiTrack.addNote({
          midi: note.pitch,
          ticks: startTicks,
          durationTicks,
          velocity: Math.max(0.01, Math.min(1, note.velocity / 127)),
        });
      }
    }
  }

  return midi;
}

export function corpusDocumentToMidiBytes(
  doc: CorpusDocument,
  knowledge?: KnowledgeRegistry
): Uint8Array {
  return corpusDocumentToMidi(doc, knowledge).toArray();
}
