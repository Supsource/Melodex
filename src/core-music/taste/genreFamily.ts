/**
 * Shared genre families for Audial-inspired production.
 * Electronic-adjacent songs use synth+sample rendering; acoustic genres keep
 * piano/guitar/strings palettes but still get mix, arrangement, and density rules.
 */

export function normalizeGenre(genre: string | undefined): string {
  return (genre ?? '').toLowerCase();
}

export function isElectronicAdjacentGenre(genre: string | undefined): boolean {
  const g = normalizeGenre(genre);
  return /lofi|edm|ambient|hip\s?hop|hiphop|trap|house|techno|dance|chill|electronic|synth/.test(g);
}

export function isAcousticGenre(genre: string | undefined): boolean {
  const g = normalizeGenre(genre);
  return /jazz|rock|cinematic|bollywood|world|folk|classical/.test(g) && !isElectronicAdjacentGenre(g);
}

export function isChillElectronicGenre(genre: string | undefined, mood?: string): boolean {
  const g = normalizeGenre(genre);
  const m = (mood ?? '').toLowerCase();
  if (m === 'energetic') return false;
  return /lofi|ambient|chill/.test(g) || m === 'chill';
}

export function prefersSustainedHarmony(genre: string | undefined, mood?: string): boolean {
  if (isChillElectronicGenre(genre, mood)) return true;
  const g = normalizeGenre(genre);
  return /ambient|lofi/.test(g);
}

export function prefersKickBassSidechain(genre: string | undefined): boolean {
  const g = normalizeGenre(genre);
  return /edm|hip\s?hop|hiphop|trap|house|techno|dance/.test(g);
}
