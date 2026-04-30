/**
 * Centralized visual tokens for the arrangement timeline + clip editor.
 * Inspired by Apple Logic Pro: graphite surfaces, blue accent, calm typography.
 *
 * Use these instead of hardcoding hex values in components so the look stays
 * coherent and tweaks land in one place.
 */

import type { ArrangementSection } from '@common/types';

export const surface = {
  /** Outer chrome (transport, headers backdrop). */
  s0: '#0d1014',
  /** Main timeline canvas. */
  s1: '#13171c',
  /** Hover / elevated panels (track headers row, ruler section strip). */
  s2: '#1a1f26',
  /** Pressed / focused / selected backgrounds. */
  s3: '#222932',
  /** Hairline border, used everywhere instead of stronger lines. */
  hairline: 'rgba(255,255,255,0.06)',
  /** Slightly stronger hairline used for section dividers and track separators. */
  hairlineStrong: 'rgba(255,255,255,0.10)'
} as const;

export const text = {
  primary: 'rgba(232,237,244,0.95)',
  secondary: 'rgba(176,186,200,0.82)',
  muted: 'rgba(140,150,166,0.65)',
  faint: 'rgba(120,130,144,0.45)'
} as const;

export const accent = {
  /** Logic-style selection / focus / play border. */
  blue: '#3b82f6',
  /** Lighter blue used for the playhead line so it pops on dark surfaces. */
  blueBright: '#60a5fa',
  /** Soft cyan used for AI-recent halos and sparkle glints. */
  ai: '#5eead4',
  /** Solid red for the record-arm / record-active state. */
  red: '#ef4444',
  /** Solo amber. */
  amber: '#f59e0b'
} as const;

/**
 * Section tints — used for section ruler strip underline, faint column tint
 * across the lanes, and as the body color of clips that have no track color.
 * Kept low-contrast on purpose so clips read as "track color first, section
 * accent second" the way Logic regions do.
 */
export const sectionTint: Record<ArrangementSection, string> = {
  intro: '#3a4a64',
  verse: '#3a5a4a',
  chorus: '#5a8a6a',
  bridge: '#7a6248',
  outro: '#5a4a6a',
  build: '#6a5a48',
  break: '#404a58'
};

/** Same set with reduced opacity, suitable as an SVG/RGB column wash. */
export const sectionWash: Record<ArrangementSection, string> = {
  intro: 'rgba(58,74,100,0.10)',
  verse: 'rgba(58,90,74,0.08)',
  chorus: 'rgba(90,138,106,0.13)',
  bridge: 'rgba(122,98,72,0.10)',
  outro: 'rgba(90,74,106,0.10)',
  build: 'rgba(106,90,72,0.10)',
  break: 'rgba(64,74,88,0.08)'
};

export const typography = {
  /** Use for ruler bar numbers, BPM, position LCD. Tabular nums + slightly tracked. */
  mono: '"SF Mono", "JetBrains Mono", ui-monospace, Menlo, monospace',
  /** Default sans body. */
  sans: '"Inter", "SF Pro Text", ui-sans-serif, system-ui, sans-serif',
  /** Tight uppercase label (track header titles, section names). */
  label: '"Inter", "SF Pro Text", ui-sans-serif, system-ui, sans-serif'
} as const;

export const radius = {
  pill: 9999,
  button: 6,
  panel: 8,
  clip: 4
} as const;

export const elevation = {
  /** Subtle inner highlight on raised panels (transport bar, track headers). */
  innerHighlight: 'inset 0 1px 0 rgba(255,255,255,0.04)',
  /** Default clip: hairline top highlight + grounded shadow — no colored glow. */
  clip: 'inset 0 1px 0 rgba(255,255,255,0.05), 0 1px 2px rgba(0,0,0,0.55)',
  /** Selected: crisp 1px blue outline only (Logic-style), minimal drop shadow. */
  selectedClip: '0 0 0 1px rgba(59,130,246,0.95), 0 2px 6px rgba(0,0,0,0.45)'
} as const;

/** Hover ring for regions — neutral, no cyan. */
export const clipHoverOutline = '0 0 0 1px rgba(255,255,255,0.10)';

/** Convert a hex color to an rgba string at the given alpha. */
export function hexToRgba(hex: string | undefined, alpha: number): string {
  if (!hex) return `rgba(255,255,255,${alpha})`;
  const cleaned = hex.replace('#', '');
  if (cleaned.length !== 6) return `rgba(255,255,255,${alpha})`;
  const r = parseInt(cleaned.substring(0, 2), 16);
  const g = parseInt(cleaned.substring(2, 4), 16);
  const b = parseInt(cleaned.substring(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return `rgba(255,255,255,${alpha})`;
  }
  return `rgba(${r},${g},${b},${alpha})`;
}

/**
 * Mix two hex colors. Used to derive clip body gradients (track color blended
 * with the section tint at 30%, etc.).
 */
export function mixHex(a: string, b: string, t: number): string {
  const ca = a.replace('#', '');
  const cb = b.replace('#', '');
  if (ca.length !== 6 || cb.length !== 6) return a;
  const ar = parseInt(ca.substring(0, 2), 16);
  const ag = parseInt(ca.substring(2, 4), 16);
  const ab = parseInt(ca.substring(4, 6), 16);
  const br = parseInt(cb.substring(0, 2), 16);
  const bg = parseInt(cb.substring(2, 4), 16);
  const bb = parseInt(cb.substring(4, 6), 16);
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  const toHex = (n: number) => n.toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(bl)}`;
}

/** Returns the resolved section tint or the supplied fallback. */
export function getSectionTint(section: ArrangementSection | undefined, fallback: string): string {
  if (!section) return fallback;
  return sectionTint[section] ?? fallback;
}

export const timelineTheme = {
  surface,
  text,
  accent,
  sectionTint,
  sectionWash,
  typography,
  radius,
  elevation,
  clipHoverOutline,
  hexToRgba,
  mixHex,
  getSectionTint
};
