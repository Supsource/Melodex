export {
  ACOUSTIC_GUITAR_DISPLAY_NAME,
  ACOUSTIC_GUITAR_FLOOR,
  ACOUSTIC_GUITAR_FLOOR_WITH_BASS,
  ACOUSTIC_GUITAR_GM_PROGRAM,
  ACOUSTIC_GUITAR_INSTRUMENT_ID,
  ACOUSTIC_GUITAR_MIDI_MAX,
  ACOUSTIC_GUITAR_MIDI_MIN,
  acousticGuitarRoleFromPrompt,
  isAcousticGuitarTrack,
  projectHasBassFloor,
  promptMentionsAcousticGuitar,
  stampAcousticGuitarIdentity,
} from './acousticGuitarIdentity';
export { ACOUSTIC_GUITAR_SECTION_DENSITY, ACOUSTIC_GUITAR_STYLE_PROFILES } from './acousticGuitarStyleProfiles';
export type {
  AcousticGuitarStyleId,
  AcousticGuitarStyleProfile,
  AcousticGuitarTexture,
} from './acousticGuitarStyleProfiles';
export { resolveAcousticGuitarStyle } from './resolveAcousticGuitarProfile';
export { generateAcousticGuitarPart, generateAcousticGuitarPartForSection } from './acousticGuitarGenerator';
export type {
  AcousticGuitarGenerationContext,
  AcousticGuitarGenerationResult,
} from './acousticGuitarGenerator';
