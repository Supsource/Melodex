/**
 * arrangementMidiGenerator.ts
 *
 * MIDI generation integrated with arrangement generator.
 * Generates clips for each section with variations, transitions, and automation.
 */

import type { ArrangementSection, Clip, JsonValue, MidiNoteEvent, Track, MusicProject } from '../../common/types';
import type { RuleNote, TheoryChord } from '../musicTheory';
import {
  generateArrangement,
  generateTransitions,
  generateAutomation,
  selectVariation,
  getDrumVariation,
  getBassVariation,
  getSectionIntensity,
  type Arrangement,
  type ArrangementBlock,
  type AutomationLane,
  type TransitionEvent,
  type EnergyLevel
} from './arrangementGenerator';
import {
  getChordProgression,
  getScale,
  voiceChord,
  generateBassline,
  chordSymbolsFromProgression
} from '../musicTheory';
import { deterministicRange } from '../../musicEngine/grooveHumanizer';

const BEATS_PER_BAR = 4;
const STEPS_PER_BEAT = 1;
const TIME_UNIT = 'beat' as const;

function barsToBeats(bars: number): number {
  return bars * BEATS_PER_BAR;
}

function getBlockStartBeat(block: ArrangementBlock): number {
  return barsToBeats(block.startBar - 1);
}

function getBlockLengthBeats(block: ArrangementBlock): number {
  return barsToBeats(block.bars);
}

function beatIndex(value: number): number {
  return Math.max(0, Math.round(value));
}

interface ArrangementMidiOptions {
  genre: string;
  energyLevel: EnergyLevel;
  bpm: number;
  key: string;
  seed?: string;
  trackTypes: Track['type'][];
}

interface GeneratedArrangementResult {
  arrangement: Arrangement;
  tracks: Track[];
  transitions: TransitionEvent[];
  automation: AutomationLane[];
  totalBars: number;
}

/**
 * Generate a full arrangement with all tracks, clips, transitions, and automation.
 */
export function generateArrangementMidi(options: ArrangementMidiOptions): GeneratedArrangementResult {
  const { genre, energyLevel, bpm, key, seed = 'arrangement', trackTypes } = options;
  
  // Generate the arrangement structure
  const arrangement = generateArrangement(genre, energyLevel, seed);
  
  // Generate transition events
  const transitions = generateTransitions(arrangement, seed);
  
  // Generate tracks with clips
  const tracks = generateArrangementTracks(arrangement, key, genre, seed, trackTypes);
  
  // Generate automation lanes
  const automation = generateArrangementAutomation(tracks, arrangement, seed);
  
  return {
    arrangement,
    tracks,
    transitions,
    automation,
    totalBars: arrangement.totalBars
  };
}

/**
 * Generate all tracks for an arrangement.
 */
function generateArrangementTracks(
  arrangement: Arrangement,
  key: string,
  genre: string,
  seed: string,
  trackTypes: Track['type'][]
): Track[] {
  const tracks: Track[] = [];
  
  // Map track types to generators
  const trackGenerators: Record<string, (block: ArrangementBlock, blockIndex: number, totalBlocks: number) => Clip | null> = {
    drums: (block, blockIndex) => generateDrumsClip(block, blockIndex, arrangement.blocks.length, genre, `${seed}:drums`),
    bass: (block, blockIndex) => generateBassClip(block, key, genre, `${seed}:bass`),
    pads: (block, blockIndex) => generatePadsClip(block, key, genre, `${seed}:pads`),
    lead: (block, blockIndex) => generateLeadClip(block, key, genre, `${seed}:lead`),
    piano: (block, blockIndex) => generatePianoClip(block, key, genre, `${seed}:piano`)
  };
  
  for (const trackType of trackTypes) {
    const generator = trackGenerators[trackType];
    if (!generator) continue;
    
    const clips: Clip[] = [];
    
    for (let i = 0; i < arrangement.blocks.length; i++) {
      const block = arrangement.blocks[i]!;
      const clip = generator(block, i, arrangement.blocks.length);
      if (clip) {
        clips.push(clip);
      }
    }
    
    if (clips.length > 0) {
      tracks.push({
        id: `track:${trackType}`,
        name: trackType.charAt(0).toUpperCase() + trackType.slice(1),
        type: trackType as Track['type'],
        clips,
        volume: 0,
        pan: 0,
        muted: false,
        solo: false,
        color: getTrackColor(trackType)
      });
    }
  }
  
  return tracks;
}

/**
 * Generate automation lanes for all tracks.
 */
function generateArrangementAutomation(
  tracks: Track[],
  arrangement: Arrangement,
  seed: string
): AutomationLane[] {
  const allAutomation: AutomationLane[] = [];
  
  for (const track of tracks) {
    const trackAutomation = generateAutomation(track.id, arrangement, track.type, `${seed}:${track.id}`);
    allAutomation.push(...trackAutomation);
  }
  
  return allAutomation;
}

/**
 * Generate a drums clip with variations.
 */
function generateDrumsClip(
  block: ArrangementBlock,
  blockIndex: number,
  totalBlocks: number,
  genre: string,
  seed: string
): Clip | null {
  void TIME_UNIT;
  void STEPS_PER_BEAT;
  const variationType = selectVariation(blockIndex % 4, 4, block.section, `${seed}:${blockIndex}`);
  const variation = getDrumVariation(variationType, `${seed}:var:${blockIndex}`);
  
  const notes: MidiNoteEvent[] = [];
  const { kick, snare, hat } = getDrumPatterns(variationType, genre);
  const startBeat = getBlockStartBeat(block);
  const lengthBeats = getBlockLengthBeats(block);
  
  // Generate kick
  for (const beat of kick) {
    for (let i = 0; i < beat.count; i++) {
      const time = beatIndex(startBeat + beat.position + i * beat.spacing + variation.timing);
      notes.push({
        id: `kick:${time}`,
        pitch: 'C1',
        midi: 36,
        time,
        duration: 0.1,
        velocity: variation.velocity * beat.velocity
      });
    }
  }
  
  // Generate snare
  for (const beat of snare) {
    for (let i = 0; i < beat.count; i++) {
      const time = beatIndex(startBeat + beat.position + i * beat.spacing + variation.timing);
      notes.push({
        id: `snare:${time}`,
        pitch: 'D1',
        midi: 38,
        time,
        duration: 0.1,
        velocity: variation.velocity * beat.velocity
      });
    }
  }
  
  // Generate hi-hat
  for (const beat of hat) {
    for (let i = 0; i < beat.count; i++) {
      const time = beatIndex(startBeat + beat.position + i * beat.spacing + variation.timing);
      notes.push({
        id: `hat:${time}`,
        pitch: 'F#1',
        midi: 42,
        time,
        duration: 0.05,
        velocity: variation.velocity * beat.velocity * 0.8
      });
    }
  }
  
  return {
    id: `clip:drums:${blockIndex}`,
    trackId: 'track:drums',
    sectionId: `section:${block.section}`,
    startBeat,
    lengthBeats,
    startBar: block.startBar,
    lengthBars: block.bars,
    section: block.section,
    barStart: block.startBar,
    barLength: block.bars,
    pattern: `${variationType}`,
    notes,
    updatedAt: new Date().toISOString()
  };
}

/**
 * Get drum patterns based on variation type.
 */
function getDrumPatterns(variationType: string, genre: string): {
  kick: Array<{ position: number; spacing: number; count: number; velocity: number }>;
  snare: Array<{ position: number; spacing: number; count: number; velocity: number }>;
  hat: Array<{ position: number; spacing: number; count: number; velocity: number }>;
} {
  // Standard 4/4 patterns
  const patterns: Record<string, { kick: Array<{ position: number; spacing: number; count: number; velocity: number }>; snare: Array<{ position: number; spacing: number; count: number; velocity: number }>; hat: Array<{ position: number; spacing: number; count: number; velocity: number }> }> = {
    A: {
      kick: [{ position: 0, spacing: 0, count: 1, velocity: 1.0 }],
      snare: [{ position: 1, spacing: 0, count: 1, velocity: 0.9 }],
      hat: [
        { position: 0, spacing: 0.5, count: 8, velocity: 0.6 },
        { position: 2, spacing: 0.5, count: 8, velocity: 0.6 }
      ]
    },
    B: {
      kick: [
        { position: 0, spacing: 0, count: 1, velocity: 1.0 },
        { position: 1.5, spacing: 0, count: 1, velocity: 0.85 }
      ],
      snare: [{ position: 1, spacing: 0, count: 1, velocity: 0.9 }],
      hat: [
        { position: 0, spacing: 1, count: 4, velocity: 0.7 }
      ]
    },
    C: {
      kick: [
        { position: 0, spacing: 0, count: 1, velocity: 0.9 },
        { position: 1.5, spacing: 0, count: 1, velocity: 0.8 },
        { position: 2.75, spacing: 0, count: 1, velocity: 0.9 }
      ],
      snare: [
        { position: 1.25, spacing: 0, count: 1, velocity: 0.85 },
        { position: 3.25, spacing: 0, count: 1, velocity: 0.8 }
      ],
      hat: [
        { position: 0, spacing: 0.75, count: 5, velocity: 0.65 }
      ]
    },
    fill: {
      kick: [
        { position: 0, spacing: 0.5, count: 8, velocity: 0.9 }
      ],
      snare: [
        { position: 0.875, spacing: 0, count: 1, velocity: 1.0 },
        { position: 1, spacing: 0, count: 1, velocity: 1.0 },
        { position: 1.125, spacing: 0, count: 1, velocity: 1.0 },
        { position: 2.875, spacing: 0, count: 1, velocity: 1.0 },
        { position: 3, spacing: 0, count: 1, velocity: 1.0 },
        { position: 3.125, spacing: 0, count: 1, velocity: 1.0 }
      ],
      hat: [
        { position: 0, spacing: 0.25, count: 16, velocity: 0.8 }
      ]
    },
    breakdown: {
      kick: [{ position: 0, spacing: 0, count: 1, velocity: 0.7 }],
      snare: [],
      hat: [
        { position: 0, spacing: 2, count: 2, velocity: 0.4 }
      ]
    }
  };
  
  return patterns[variationType] ?? patterns.A!;
}

/**
 * Generate a bass clip with variations.
 */
function generateBassClip(
  block: ArrangementBlock,
  key: string,
  genre: string,
  seed: string
): Clip | null {
  const variationType = selectVariation(0, 4, block.section, `${seed}:var`);
  const variation = getBassVariation(variationType, `${seed}:var`);
  
  const progression = getChordProgression(key, genre, seed);
  const notes: MidiNoteEvent[] = [];
  const startBeat = getBlockStartBeat(block);
  const lengthBeats = getBlockLengthBeats(block);
  
  let chordIndex = 0;
  const barsPerChord = Math.max(1, Math.floor(block.bars / progression.length));
  
  for (let bar = 0; bar < block.bars && chordIndex < progression.length; bar++) {
    const chord = progression[chordIndex]!;
    const root = chord.root - 24; // One octave down
    
    // Generate bass notes based on variation
    for (const hit of variation.type === 'A' ? [0, 1, 2, 3] :
                   variation.type === 'B' ? [0, 0.75, 1.5, 2, 2.75, 3.5] :
                   variation.type === 'C' ? [0, 1.25, 2, 3.25] :
                   variation.type === 'fill' ? [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5] :
                   variation.type === 'breakdown' ? [0, 2] : [0, 1, 2, 3]) {
      const time = beatIndex(startBeat + barsToBeats(bar) + hit);
      notes.push({
        id: `bass:${time}`,
        pitch: midiToNoteName(root),
        midi: root,
        time,
        duration: 0.25,
        velocity: variation.velocity * (0.7 + deterministicRange(`${seed}:${time}`, 0, 0.3))
      });
    }
    
    if (bar % barsPerChord === barsPerChord - 1) {
      chordIndex++;
    }
  }
  
  return {
    id: `clip:bass:${block.startBar}`,
    trackId: 'track:bass',
    sectionId: `section:${block.section}`,
    startBeat,
    lengthBeats,
    startBar: block.startBar,
    lengthBars: block.bars,
    section: block.section,
    barStart: block.startBar,
    barLength: block.bars,
    pattern: `${variationType}`,
    notes,
    updatedAt: new Date().toISOString()
  };
}

/**
 * Generate a pads clip with variations.
 */
function generatePadsClip(
  block: ArrangementBlock,
  key: string,
  genre: string,
  seed: string
): Clip | null {
  const variationType = selectVariation(0, 4, block.section, `${seed}:var`);
  const intensity = getSectionIntensity(block.section, 0.8, 'medium');
  
  const progression = getChordProgression(key, genre, seed);
  const notes: MidiNoteEvent[] = [];
  const startBeat = getBlockStartBeat(block);
  const lengthBeats = getBlockLengthBeats(block);
  
  const sustainBars = variationType === 'A' ? 2 : variationType === 'B' ? 1 : variationType === 'C' ? 0.5 : 2;
  
  let chordIndex = 0;
  const barsPerChord = Math.max(1, Math.floor(block.bars / progression.length));
  
  for (let bar = 0; bar < block.bars && chordIndex < progression.length; bar += sustainBars) {
    const chord = progression[chordIndex]!;
    const voiced = voiceChord(chord);
    
    // Generate pad notes
    for (const midi of voiced) {
      const time = beatIndex(startBeat + barsToBeats(bar));
      notes.push({
        id: `pad:${midi}:${time}`,
        pitch: midiToNoteName(midi),
        midi,
        time,
        duration: barsToBeats(sustainBars),
        velocity: intensity * (0.6 + deterministicRange(`${seed}:${midi}:${bar}`, 0, 0.2))
      });
    }
    
    chordIndex++;
  }
  
  return {
    id: `clip:pads:${block.startBar}`,
    trackId: 'track:pads',
    sectionId: `section:${block.section}`,
    startBeat,
    lengthBeats,
    startBar: block.startBar,
    lengthBars: block.bars,
    section: block.section,
    barStart: block.startBar,
    barLength: block.bars,
    pattern: `${variationType}`,
    notes,
    updatedAt: new Date().toISOString()
  };
}

/**
 * Generate a lead melody clip with variations.
 */
function generateLeadClip(
  block: ArrangementBlock,
  key: string,
  genre: string,
  seed: string
): Clip | null {
  const variationType = selectVariation(0, 4, block.section, `${seed}:var`);
  const intensity = getSectionIntensity(block.section, 0.8, 'medium');
  
  const scale = getScale(key).map(n => n + 12);
  const notes: MidiNoteEvent[] = [];
  const startBeat = getBlockStartBeat(block);
  const lengthBeats = getBlockLengthBeats(block);
  
  // Generate melody based on variation
  const density = variationType === 'A' ? 0.8 : variationType === 'B' ? 0.6 : variationType === 'C' ? 1.0 : 0.4;
  const beatsPerNote = Math.round(1 / density);
  
  for (let bar = 0; bar < block.bars; bar += 1) {
    for (let beat = 0; beat < 4; beat += beatsPerNote) {
      const scaleIndex = Math.floor(deterministicRange(`${seed}:${bar}:${beat}`, 0, scale.length));
      const midi = scale[scaleIndex] ?? 60;
      const time = beatIndex(startBeat + barsToBeats(bar) + beat);
      
      notes.push({
        id: `lead:${time}`,
        pitch: midiToNoteName(midi),
        midi,
        time,
        duration: beatsPerNote * 0.9,
        velocity: intensity * (0.7 + deterministicRange(`${seed}:vel:${time}`, 0, 0.3))
      });
    }
  }
  
  return {
    id: `clip:lead:${block.startBar}`,
    trackId: 'track:lead',
    sectionId: `section:${block.section}`,
    startBeat,
    lengthBeats,
    startBar: block.startBar,
    lengthBars: block.bars,
    section: block.section,
    barStart: block.startBar,
    barLength: block.bars,
    pattern: `${variationType}`,
    notes,
    updatedAt: new Date().toISOString()
  };
}

/**
 * Generate a piano clip with variations.
 */
function generatePianoClip(
  block: ArrangementBlock,
  key: string,
  genre: string,
  seed: string
): Clip | null {
  const variationType = selectVariation(0, 4, block.section, `${seed}:var`);
  const intensity = getSectionIntensity(block.section, 0.8, 'medium');
  
  const progression = getChordProgression(key, genre, seed);
  const notes: MidiNoteEvent[] = [];
  const startBeat = getBlockStartBeat(block);
  const lengthBeats = getBlockLengthBeats(block);
  
  let chordIndex = 0;
  const barsPerChord = Math.max(1, Math.floor(block.bars / progression.length));
  
  for (let bar = 0; bar < block.bars && chordIndex < progression.length; bar += 2) {
    const chord = progression[chordIndex]!;
    const voiced = voiceChord(chord);
    
    // Generate arpeggio pattern
    const arpPattern = variationType === 'A' ? [0, 2, 4, 2] :
                       variationType === 'B' ? [0, 2, 4, 5, 4, 2] :
                       variationType === 'C' ? [0, 4, 2, 5, 3, 6] :
                       [0];
    
    for (let i = 0; i < 8; i++) {
      const noteIndex = i % arpPattern.length;
      const midi = voiced[noteIndex % voiced.length] ?? 60;
      const time = beatIndex(startBeat + barsToBeats(bar) + i * 0.5);
      
      notes.push({
        id: `piano:${time}`,
        pitch: midiToNoteName(midi),
        midi,
        time,
        duration: 0.4,
        velocity: intensity * (0.6 + deterministicRange(`${seed}:${time}`, 0, 0.3))
      });
    }
    
    chordIndex++;
  }
  
  return {
    id: `clip:piano:${block.startBar}`,
    trackId: 'track:piano',
    sectionId: `section:${block.section}`,
    startBeat,
    lengthBeats,
    startBar: block.startBar,
    lengthBars: block.bars,
    section: block.section,
    barStart: block.startBar,
    barLength: block.bars,
    pattern: `${variationType}`,
    notes,
    updatedAt: new Date().toISOString()
  };
}

/**
 * Get track color based on type.
 */
function getTrackColor(trackType: string): string {
  const colors: Record<string, string> = {
    drums: '#FF5722',
    bass: '#9C27B0',
    pads: '#3F51B5',
    lead: '#00BCD4',
    piano: '#4CAF50',
    strings: '#E91E63',
    guitar: '#FF9800'
  };
  return colors[trackType] ?? '#607D8B';
}

/**
 * Convert MIDI note number to note name.
 */
function midiToNoteName(midi: number): string {
  const noteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const octave = Math.floor(midi / 12) - 1;
  const note = noteNames[midi % 12] ?? 'C';
  return `${note}${octave}`;
}

/**
 * Create a full music project from generated arrangement.
 */
export function createProjectFromArrangement(
  genre: string,
  energyLevel: EnergyLevel,
  bpm: number,
  key: string,
  trackTypes: Track['type'][] = ['drums', 'bass', 'pads', 'lead'],
  seed = 'project'
): MusicProject {
  const { tracks, transitions, automation, totalBars } = generateArrangementMidi({
    genre,
    energyLevel,
    bpm,
    key,
    seed,
    trackTypes
  });
  
  // Add automation to tracks
  for (const lane of automation) {
    const track = tracks.find(t => t.id === lane.trackId);
    if (track) {
      (track as Track & { automation?: AutomationLane[] }).automation = 
        [...((track as Track & { automation?: AutomationLane[] }).automation ?? []), lane];
    }
  }
  
  const arrangement = generateArrangement(genre, energyLevel, seed);
  
  return {
    version: '1.0',
    id: `project:${seed}`,
    name: `${genre.charAt(0).toUpperCase() + genre.slice(1)} ${energyLevel} Energy`,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    bpm,
    key,
    timeSignature: '4/4',
    arrangement: arrangement.blocks.map(b => ({
      id: `section:${b.section}:${b.startBar}`,
      type: b.section,
      startBar: b.startBar,
      length: b.bars
    })),
    tracks,
    metadata: {
      genre,
      energyLevel,
      transitions: transitions as unknown as JsonValue,
      automation: automation as unknown as JsonValue
    } as Record<string, JsonValue>,
    durationBeats: totalBars * BEATS_PER_BAR,
    durationBars: totalBars
  };
}

// Log stats
console.log('[ArrangementMidiGenerator] Module loaded');
