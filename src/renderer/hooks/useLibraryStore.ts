import { create } from 'zustand';

import { getDesktopApi } from '@/lib/ipc';
import { getPatternById, createMidiNotesFromPattern, type MidiPattern } from '../../music/midiPatterns';
import type {
  LibraryInstrument,
  LibraryMidiClip,
  LibrarySample,
  LibraryTemplate,
  MidiNoteEvent,
  ProjectMeta
} from '@common/types';
import type { MusicStyle, TrackType } from '@common/types';

interface LibraryState {
  isLibraryOpen: boolean;
  recentProjects: ProjectMeta[];
  instruments: LibraryInstrument[];
  samples: LibrarySample[];
  midiClips: LibraryMidiClip[];
  templates: LibraryTemplate[];
  isLoadingRecent: boolean;
  isLoadingSamples: boolean;
  isProjectBrowserOpen: boolean;
  setLibraryOpen: (open: boolean) => void;
  toggleLibrary: () => void;
  loadRecentProjects: () => Promise<void>;
  removeRecentProjectEntry: (projectId: string) => Promise<void>;
  setProjectBrowserOpen: (open: boolean) => void;
  loadSamples: () => Promise<void>;
  addSampleFolder: () => Promise<void>;
  getMidiPatternNotes: (patternId: string, startBar: number) => MidiNoteEvent[];
  getMidiPattern: (patternId: string) => MidiPattern | undefined;
}

const DEFAULT_INSTRUMENTS: LibraryInstrument[] = [
  {
    id: 'drums',
    name: 'Drum Kit',
    type: 'drums',
    description: 'Full drum kit with kick, snare, hi-hat, and percussion',
    icon: 'drum',
    color: '#ff7a59'
  },
  {
    id: 'bass',
    name: 'Bass Synth',
    type: 'bass',
    description: 'Deep bass synth for low-end foundation',
    icon: 'bass',
    color: '#58d5ff'
  },
  {
    id: 'piano',
    name: 'Piano',
    type: 'piano',
    description: 'Classic piano sound for chords and melodies',
    icon: 'piano',
    color: '#ffd166'
  },
  {
    id: 'pads',
    name: 'Pads',
    type: 'pads',
    description: 'Atmospheric pads for texture and ambience',
    icon: 'pads',
    color: '#b785ff'
  },
  {
    id: 'lead',
    name: 'Lead Synth',
    type: 'lead',
    description: 'Melodic synth lead for hooks and melodies',
    icon: 'lead',
    color: '#ff9ecf'
  },
  {
    id: 'guitar',
    name: 'Guitar',
    type: 'guitar',
    description: 'Acoustic or electric guitar for rhythm and melody',
    icon: 'guitar',
    color: '#ffcf7d'
  },
  {
    id: 'strings',
    name: 'Strings',
    type: 'strings',
    description: 'Orchestral strings for cinematic feel',
    icon: 'strings',
    color: '#7fe7c4'
  },
  {
    id: 'ambient',
    name: 'Ambient',
    type: 'ambient',
    description: 'Ethereal ambient textures',
    icon: 'ambient',
    color: '#62c8a7'
  }
];

const DEFAULT_SAMPLES: LibrarySample[] = [
  {
    id: 'kick-808',
    name: '808 Kick',
    category: 'Drums',
    duration: 0.5,
    waveformData: [0.8, 0.6, 0.3, 0.1, 0.05]
  },
  {
    id: 'snare-tight',
    name: 'Tight Snare',
    category: 'Drums',
    duration: 0.3,
    waveformData: [0.7, 0.4, 0.2, 0.1]
  },
  {
    id: 'hat-closed',
    name: 'Closed Hi-Hat',
    category: 'Drums',
    duration: 0.1,
    waveformData: [0.5, 0.2, 0.1]
  },
  {
    id: 'hat-open',
    name: 'Open Hi-Hat',
    category: 'Drums',
    duration: 0.4,
    waveformData: [0.6, 0.3, 0.15, 0.1, 0.05]
  },
  {
    id: 'perc-shaker',
    name: 'Shaker',
    category: 'Percussion',
    duration: 0.2,
    waveformData: [0.4, 0.3, 0.25, 0.2]
  },
  {
    id: 'perc-tom',
    name: 'Tom Fill',
    category: 'Percussion',
    duration: 0.6,
    waveformData: [0.9, 0.7, 0.4, 0.2, 0.1]
  }
];

const DEFAULT_MIDI_CLIPS: LibraryMidiClip[] = [
  {
    id: 'midi-chord-prog-1',
    name: 'Minor Pop Progression',
    category: 'Chords',
    tags: ['pop', 'minor', '4-bar']
  },
  {
    id: 'midi-chord-prog-2',
    name: 'Major Lofi Progression',
    category: 'Chords',
    tags: ['lofi', 'major', 'chill']
  },
  {
    id: 'midi-drum-basic',
    name: 'Basic Beat',
    category: 'Drums',
    tags: ['basic', '4/4', 'backbeat']
  },
  {
    id: 'midi-drum-half-time',
    name: 'Half-Time Groove',
    category: 'Drums',
    tags: ['half-time', 'groove', 'hiphop']
  },
  {
    id: 'midi-bass-walking',
    name: 'Walking Bass',
    category: 'Bass',
    tags: ['walking', 'jazz', 'bassline']
  },
  {
    id: 'midi-bass-synth-pattern',
    name: 'Synth Bass Pattern',
    category: 'Bass',
    tags: ['synth', 'electronic', 'pattern']
  }
];

const DEFAULT_TEMPLATES: LibraryTemplate[] = [
  {
    id: 'template-lofi-1',
    name: 'LoFi Beat',
    genre: 'lofi',
    description: 'Chill lofi hip hop beat with jazzy chords',
    bpm: 85,
    key: 'A minor',
    tracks: ['drums', 'bass', 'piano', 'pads']
  },
  {
    id: 'template-hiphop-1',
    name: 'Trap Beat',
    genre: 'hiphop',
    description: 'Hard-hitting trap beat with 808s',
    bpm: 140,
    key: 'C minor',
    tracks: ['drums', 'bass', 'lead']
  },
  {
    id: 'template-cinematic-1',
    name: 'Epic Cinematic',
    genre: 'cinematic',
    description: 'Large orchestral cinematic piece',
    bpm: 90,
    key: 'D minor',
    tracks: ['drums', 'strings', 'pads', 'lead']
  },
  {
    id: 'template-pop-1',
    name: 'Pop Verse',
    genre: 'lofi',
    description: 'Catchy pop verse with piano and guitar',
    bpm: 118,
    key: 'G major',
    tracks: ['drums', 'bass', 'piano', 'guitar']
  }
];

const LIBRARY_VISIBILITY_STORAGE_KEY = 'melodex-studio.library.open.v1';

function readLibraryVisibility(): boolean {
  if (typeof window === 'undefined') {
    return true;
  }

  try {
    const raw = window.localStorage.getItem(LIBRARY_VISIBILITY_STORAGE_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

function persistLibraryVisibility(open: boolean): void {
  try {
    window.localStorage.setItem(LIBRARY_VISIBILITY_STORAGE_KEY, String(open));
  } catch {
    // Persistence is best-effort
  }
}

export const useLibraryStore = create<LibraryState>((set, get) => ({
  isLibraryOpen: readLibraryVisibility(),
  recentProjects: [],
  instruments: DEFAULT_INSTRUMENTS,
  samples: DEFAULT_SAMPLES,
  midiClips: DEFAULT_MIDI_CLIPS,
  templates: DEFAULT_TEMPLATES,
  isLoadingRecent: false,
  isLoadingSamples: false,
  isProjectBrowserOpen: false,

  setLibraryOpen: (open: boolean) => {
    set({ isLibraryOpen: open });
    persistLibraryVisibility(open);
  },

  toggleLibrary: () => {
    const current = get().isLibraryOpen;
    set({ isLibraryOpen: !current });
    persistLibraryVisibility(!current);
  },

  loadRecentProjects: async () => {
    set({ isLoadingRecent: true });
    try {
      const api = getDesktopApi();
      const result = await api.project.listRecent();
      if (result.success) {
        set({ recentProjects: result.data });
      }
    } catch {
      set({ recentProjects: [] });
    } finally {
      set({ isLoadingRecent: false });
    }
  },

  removeRecentProjectEntry: async (projectId: string) => {
    try {
      const api = getDesktopApi();
      const result = await api.project.removeRecent(projectId);
      if (result.success) {
        set({ recentProjects: result.data });
      }
    } catch {
      // keep existing list on failure
    }
  },

  setProjectBrowserOpen: (open: boolean) => {
    set({ isProjectBrowserOpen: open });
    if (open) {
      void get().loadRecentProjects();
    }
  },

  loadSamples: async () => {
    set({ isLoadingSamples: true });
    try {
      const api = getDesktopApi();
      if (!api.library?.scanSamples) {
        return;
      }
      const result = await api.library.scanSamples();
      if (result.success && result.data.length > 0) {
        set({ samples: result.data });
      }
      // Keep DEFAULT_SAMPLES as fallback when scan returns empty
    } catch {
      // Keep stub samples on failure
    } finally {
      set({ isLoadingSamples: false });
    }
  },

  addSampleFolder: async () => {
    try {
      const api = getDesktopApi();
      if (!api.library?.addSampleFolder) {
        return;
      }
      const result = await api.library.addSampleFolder();
      if (result.success && result.data.samples.length > 0) {
        set({ samples: result.data.samples });
      }
    } catch {
      // ignore
    }
  },

  getMidiPatternNotes: (patternId: string, startBar: number): MidiNoteEvent[] => {
    const pattern = getPatternById(patternId);
    if (!pattern) return [];
    return createMidiNotesFromPattern(pattern, startBar);
  },

  getMidiPattern: (patternId: string): MidiPattern | undefined => {
    return getPatternById(patternId);
  }
}));
