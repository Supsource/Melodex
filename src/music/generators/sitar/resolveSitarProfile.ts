import { SITAR_STYLE_PROFILES, type SitarStyleId, type SitarStyleProfile } from './sitarStyleProfiles';

export function resolveSitarStyle(
  genre: string,
  mood: string,
  bpm = 90,
  promptKeywords = '',
  explicit?: SitarStyleId
): SitarStyleProfile {
  if (explicit && SITAR_STYLE_PROFILES[explicit]) {
    return SITAR_STYLE_PROFILES[explicit];
  }

  const blob = `${genre} ${mood} ${promptKeywords}`.toLowerCase();

  if (/\b(lofi|lo-fi|dusty|sleepy|tape)\b/.test(blob)) {
    return SITAR_STYLE_PROFILES.lofi_sitar;
  }
  if (/\b(punjabi|desi rap|bhangra)\b/.test(blob)) {
    return SITAR_STYLE_PROFILES.punjabi_hiphop_sitar;
  }
  if (/\b(catchy|melodic rap|hooky|emotional)\b/.test(blob) && !/\bdark\b/.test(blob)) {
    return SITAR_STYLE_PROFILES.melodic_rap_sitar;
  }
  if (/\b(dark|phrygian|minor trap)\b/.test(blob) || (/\btrap\b/.test(blob) && (bpm >= 125 || /\bdark\b/.test(blob)))) {
    return SITAR_STYLE_PROFILES.dark_trap_sitar;
  }
  if (/\btrap\b/.test(blob) && bpm >= 125) {
    return SITAR_STYLE_PROFILES.dark_trap_sitar;
  }
  if (genre === 'lofi' || genre === 'ambient') {
    return SITAR_STYLE_PROFILES.lofi_sitar;
  }
  if (genre === 'bollywood' || genre === 'world') {
    return SITAR_STYLE_PROFILES.punjabi_hiphop_sitar;
  }

  return SITAR_STYLE_PROFILES.modern_rap_sitar;
}
