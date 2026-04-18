import { deterministicRange, deterministicUnit } from '../musicEngine/grooveHumanizer';

export interface Note {
  time: number;
  pitch: number;
  velocity: number;
  duration: number;
}

export interface MelodyVariationOptions {
  variationRate: number;
  seed?: string;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function octaveJump(note: Note, scaleNotes: number[], token: string, index: number): Note | null {
  const seed = `${token}:octave:${index}:${note.pitch}`;
  
  if (deterministicUnit(seed) > 0.4) {
    return null;
  }
  
  const octaveShift = deterministicUnit(seed + ':dir') > 0.5 ? 12 : -12;
  const newPitch = note.pitch + octaveShift;
  
  if (newPitch >= 60 && newPitch <= 84) {
    return {
      ...note,
      pitch: newPitch,
      velocity: note.velocity * 0.8
    };
  }
  
  return null;
}

export function passingNote(note: Note, prevNote: Note | null, scaleNotes: number[], token: string, index: number): Note | null {
  if (!prevNote) return null;
  
  const seed = `${token}:passing:${index}:${note.pitch}`;
  
  if (deterministicUnit(seed) > 0.35) {
    return null;
  }
  
  const direction = note.pitch > prevNote.pitch ? 1 : -1;
  const passingPitch = prevNote.pitch + direction;
  
  const isInScale = scaleNotes.some(n => Math.abs(n - passingPitch) < 1);
  
  if (isInScale) {
    return {
      time: prevNote.time + prevNote.duration * 0.5,
      pitch: passingPitch,
      velocity: note.velocity * 0.5,
      duration: prevNote.duration * 0.25
    };
  }
  
  return null;
}

export function rhythmVariation(note: Note, token: string, index: number): Note {
  const seed = `${token}:rhythm:${index}:${note.pitch}`;
  const variation = deterministicUnit(seed);
  
  if (variation < 0.2) {
    return { ...note, duration: note.duration * 1.5 };
  } else if (variation < 0.4) {
    return { ...note, duration: note.duration * 0.5 };
  }
  
  return note;
}

export function noteRepeat(note: Note, token: string, index: number, maxRepeats: number = 2): Note[] {
  const seed = `${token}:repeat:${index}:${note.pitch}`;
  
  if (deterministicUnit(seed) > 0.5) {
    return [note];
  }
  
  const repeatCount = Math.floor(deterministicRange(seed + ':count', 1, maxRepeats + 1));
  const result: Note[] = [];
  
  const baseVelocity = note.velocity * 0.7;
  const repeatDuration = note.duration / (repeatCount + 1);
  
  for (let i = 0; i <= repeatCount; i++) {
    result.push({
      ...note,
      time: note.time + (i * repeatDuration),
      pitch: note.pitch,
      velocity: baseVelocity / (1 + i * 0.2),
      duration: repeatDuration * 0.9
    });
  }
  
  return result;
}

export function applyMelodyVariation(
  melodyNotes: Note[],
  scaleNotes: number[] = [],
  options: MelodyVariationOptions = { variationRate: 0.3 }
): Note[] {
  const token = options.seed ?? `melody-var:${Date.now()}`;
  const variationRate = clamp(options.variationRate, 0.2, 0.4);
  
  if (melodyNotes.length === 0) {
    return melodyNotes;
  }
  
  const result: Note[] = [];
  
  for (let i = 0; i < melodyNotes.length; i++) {
    const note = melodyNotes[i];
    const seed = `${token}:apply:${i}`;
    const shouldVary = deterministicUnit(seed) < variationRate;
    
    if (!shouldVary) {
      result.push(note as Note);
      continue;
    }
    
    const variationType = deterministicUnit(`${seed}:type`);
    const prevNote: Note | null = i > 0 ? (melodyNotes[i - 1] as Note) : null;
    
    if (variationType < 0.25 && scaleNotes.length > 0) {
      const repeated = noteRepeat(note as Note, token, i);
      result.push(...repeated);
    } else if (variationType < 0.5 && scaleNotes.length > 0) {
      const jumped = octaveJump(note as Note, scaleNotes, token, i);
      if (jumped) {
        result.push(note as Note);
        result.push(jumped);
      } else {
        result.push(note as Note);
      }
    } else if (variationType < 0.75 && scaleNotes.length > 0) {
      const passing = passingNote(note as Note, prevNote, scaleNotes, token, i);
      if (passing) {
        result.push(passing);
      }
      result.push(note as Note);
    } else {
      const varied = rhythmVariation(note as Note, token, i);
      result.push(varied);
    }
  }
  
  console.log(`[MelodyVariation] Applied to ${melodyNotes.length} notes → ${result.length} notes`);
  
  return result.sort((a, b) => a.time - b.time);
}