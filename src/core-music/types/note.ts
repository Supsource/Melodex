export interface GenNote {
  pitch: number;
  startBeat: number;
  duration: number;
  velocity: number;
  channel?: number;
  id?: string;
  articulation?: import('./performance').ArticulationType;
}

export interface GenClip {
  trackId: string;
  sectionId: string;
  startBar: number;
  length: number;
  notes: GenNote[];
  type: 'midi';
}

export interface GenTrack {
  id: string;
  name: string;
  type: string;
  gmProgram: number;
  channel: number;
  clips: GenClip[];
}

export interface GenSong {
  id: string;
  tempo: number;
  key: string;
  tracks: GenTrack[];
  totalBars: number;
  dna?: import('./songDNA').SongDNA;
}
