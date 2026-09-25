import {
  ACOUSTIC_GUITAR_STYLE_PROFILES,
  type AcousticGuitarStyleId,
  type AcousticGuitarStyleProfile,
} from './acousticGuitarStyleProfiles';

export function resolveAcousticGuitarStyle(
  genre: string,
  mood: string,
  bpm = 90,
  promptKeywords = '',
  explicit?: AcousticGuitarStyleId
): AcousticGuitarStyleProfile {
  if (explicit && ACOUSTIC_GUITAR_STYLE_PROFILES[explicit]) {
    return ACOUSTIC_GUITAR_STYLE_PROFILES[explicit];
  }

  const blob = `${genre} ${mood} ${promptKeywords}`.toLowerCase();

  if (/\b(fingerpick(?:ed)?|finger picked|arpeggio)\b/.test(blob)) {
    return ACOUSTIC_GUITAR_STYLE_PROFILES.fingerpicked;
  }
  if (/\b(punjabi|desi|bhangra)\b/.test(blob)) {
    return ACOUSTIC_GUITAR_STYLE_PROFILES.punjabi_acoustic;
  }
  if (/\b(emotional|sad|bigger chorus|ballad)\b/.test(blob)) {
    return ACOUSTIC_GUITAR_STYLE_PROFILES.emotional_acoustic;
  }
  if (/\b(lofi|lo-fi|dusty|sleepy)\b/.test(blob) || genre === 'lofi' || (bpm <= 84 && /\bchill\b/.test(blob))) {
    return ACOUSTIC_GUITAR_STYLE_PROFILES.lofi_acoustic;
  }
  if (/\b(hip.?hop|rap|808|trap)\b/.test(blob) || genre === 'hiphop') {
    return ACOUSTIC_GUITAR_STYLE_PROFILES.melodic_rap_guitar;
  }
  if (/\b(strum|rhythm|chords?)\b/.test(blob)) {
    return ACOUSTIC_GUITAR_STYLE_PROFILES.soft_strummed;
  }
  if (genre === 'ambient') {
    return ACOUSTIC_GUITAR_STYLE_PROFILES.lofi_acoustic;
  }

  return ACOUSTIC_GUITAR_STYLE_PROFILES.modern_acoustic;
}
