import { deterministicRange, deterministicUnit } from '../musicEngine/grooveHumanizer';
import type { MidiNoteEvent } from '@common/types';
import type { MusicContext, ChordStep } from './MusicContext';

const SCALE_INTERVALS: Record<string, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11]
};

const NOTE_TO_SEMITONE: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3,
  E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8,
  Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11
};

function getScaleNotes(context: MusicContext, octave: number): number[] {
  const scaleType = context.isMinor ? 'minor' : 'major';
  const intervals = SCALE_INTERVALS[scaleType] ?? SCALE_INTERVALS.major ?? [0, 2, 4, 5, 7, 9, 11];
  const tonicSemitone = NOTE_TO_SEMITONE[context.key] ?? 0;
  
  const notes: number[] = [];
  for (let oct = octave - 1; oct <= octave + 1; oct++) {
    for (const interval of intervals) {
      notes.push(12 * (oct + 1) + tonicSemitone + interval);
    }
  }
  return notes.sort((a, b) => a - b);
}

function getChordTones(chord: ChordStep): number[] {
  return chord.chordNotes;
}

function getPassingTones(context: MusicContext, octave: number): number[] {
  const scaleNotes = getScaleNotes(context, octave);
  return scaleNotes;
}

function note(midi: number, time: number, duration: number, velocity: number): MidiNoteEvent {
  return {
    id: `n-${midi}-${time}-${Math.random().toString(36).slice(2)}`,
    pitch: `MIDI:${midi}`,
    midi,
    time,
    duration,
    velocity
  };
}

export function generateMelodyFromMotif(
  context: MusicContext,
  motifIntervals: number[],
  targetBars: number
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const baseVelocity = 0.7 + (context.intensity * 0.2);
  const baseOctave = context.sectionType === 'chorus' ? 5 : 4;
  
  const barDuration = 4 / context.bpm * 60;
  const motifBars = Math.min(2, targetBars);
  
  for (let bar = 0; bar < targetBars; bar++) {
    const chordStep = context.chordProgression.find((c) => c.bar === context.barStart + bar);
    const chordNotes = chordStep?.chordNotes ?? [];
    const chordRoot = chordStep?.rootMidi ?? 60;
    
    const isMotifRepeat = bar >= motifBars && bar % motifBars === 0;
    const variationType = isMotifRepeat 
      ? deterministicUnit(`${context.seed}:var:${bar}`) > 0.5 
        ? 'transpose' 
        : 'rhythm'
      : 'original';
    
    const barStartTime = bar * barDuration;
    
    if (variationType === 'original' || variationType === 'transpose') {
      const beats = [0, 1, 2, 3];
      
      for (const beat of beats) {
        const useChordTone = deterministicUnit(`${context.seed}:chordtone:${bar}:${beat}`) > 0.3;
        let midi: number;
        
        if (useChordTone && chordNotes.length > 0) {
          const chordNoteIndex = deterministicRange(`${context.seed}:chordidx:${bar}:${beat}`, 0, chordNotes.length - 1);
          const noteVal = chordNotes[Math.floor(chordNoteIndex)];
          midi = (noteVal ?? 60) + (variationType === 'transpose' ? deterministicRange(`${context.seed}:transpose:${bar}`, -5, 5) : 0);
        } else {
          const scaleNotes = getScaleNotes(context, baseOctave);
          const scaleIndex = deterministicRange(`${context.seed}:scaleidx:${bar}:${beat}`, 0, scaleNotes.length - 1);
          const noteVal = scaleNotes[Math.floor(scaleIndex)];
          midi = noteVal ?? 60;
        }
        
        const velocity = baseVelocity + (deterministicUnit(`${context.seed}:vel:${bar}:${beat}`) - 0.5) * 0.1;
        const duration = beat === 3 ? barDuration * 0.9 : barDuration * 0.85;
        
        notes.push(note(midi, barStartTime + (beat * barDuration / 4), duration, velocity));
      }
    } else {
      const beats = [0, 2];
      for (const beat of beats) {
        const useChordTone = deterministicUnit(`${context.seed}:chordtone:${bar}:${beat}`) > 0.2;
        let midi: number;
        
        if (useChordTone && chordNotes.length > 0) {
          midi = chordNotes[0] ?? chordRoot;
        } else {
          const motifIdx = deterministicRange(`${context.seed}:motif:${bar}:${beat}`, 0, motifIntervals.length - 1);
          const interval = motifIntervals[Math.floor(motifIdx)] ?? 0;
          midi = chordRoot + interval;
        }
        
        const velocity = baseVelocity * 0.8;
        const duration = barDuration * 0.9;
        
        notes.push(note(midi, barStartTime + (beat * barDuration / 4), duration, velocity));
      }
    }
  }
  
  return notes;
}

export function generateBassLine(context: MusicContext): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const barDuration = 4 / context.bpm * 60;
  const baseVelocity = 0.75 + (context.intensity * 0.15);
  
  for (const chordStep of context.chordProgression) {
    const rootMidi = chordStep.rootMidi;
    const barStartTime = (chordStep.bar - context.barStart) * barDuration;
    
    const pattern = deterministicUnit(`${context.seed}:basspat:${chordStep.bar}`) > 0.5 
      ? 'root-on-1' 
      : 'root-fifth';
    
    notes.push(note(rootMidi - 12, barStartTime, barDuration * 0.9, baseVelocity));
    
    if (pattern === 'root-fifth' && deterministicUnit(`${context.seed}:bass5:${chordStep.bar}`) > 0.6) {
      const fifthMidi = rootMidi - 12 + 7;
      notes.push(note(fifthMidi, barStartTime + barDuration * 0.5, barDuration * 0.4, baseVelocity * 0.7));
    }
    
    if (deterministicUnit(`${context.seed}:passing:${chordStep.bar}`) > 0.4 && chordStep.bar < context.barStart + context.barLength - 1) {
      const nextChord = context.chordProgression.find((c) => c.bar === chordStep.bar + 1);
      if (nextChord) {
        const passingMidi = (rootMidi + nextChord.rootMidi) / 2;
        if (Math.abs(passingMidi - rootMidi) > 2) {
          notes.push(note(Math.round(passingMidi) - 12, barStartTime + barDuration * 0.75, barDuration * 0.2, baseVelocity * 0.5));
        }
      }
    }
  }
  
  return notes;
}

export function generateChordVoicings(context: MusicContext): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const barDuration = 4 / context.bpm * 60;
  const baseVelocity = 0.6 + (context.intensity * 0.15);
  
  for (const chordStep of context.chordProgression) {
    const barStartTime = (chordStep.bar - context.barStart) * barDuration;
    const chordNotes = chordStep.chordNotes;
    
    const voicingType = context.noteDensity > 0.6 ? 'spread' : 'block';
    
    if (voicingType === 'block') {
      for (let i = 0; i < Math.min(4, chordNotes.length); i++) {
        const noteVal = chordNotes[i];
        if (noteVal !== undefined) {
          notes.push(note(noteVal, barStartTime, barDuration * 0.85, baseVelocity));
        }
      }
    } else {
      for (let beat = 0; beat < 4; beat++) {
        const noteIdx = deterministicRange(`${context.seed}:voic:${chordStep.bar}:${beat}`, 0, chordNotes.length - 1);
        const midi = chordNotes[Math.floor(noteIdx)];
        if (midi !== undefined) {
          const velocity = baseVelocity * (beat === 0 ? 1 : 0.7);
          notes.push(note(midi, barStartTime + (beat * barDuration / 4), barDuration / 4 * 0.9, velocity));
        }
      }
    }
  }
  
  return notes;
}