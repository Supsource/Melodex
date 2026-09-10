export { generateSong, generateSongFromIntent, buildMelodyForSection } from './SongGenerator';
export type { GenerateOptions } from './SongGenerator';
export {
  generateBassLine,
  clampBassPitch,
  bassLineAllowedPitchesForBar,
  BASS_PITCH_MIN,
  BASS_PITCH_MAX
} from './BassLine';
export { generateChordVoicing } from './ChordVoicer';
export { generateTexturePad } from './TexturePad';
