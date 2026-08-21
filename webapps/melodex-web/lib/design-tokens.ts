/**
 * Melodex Studio design tokens.
 * CSS variables in globals.css are the source of truth;
 * this module exposes typed references for use in JS/TS (e.g. Framer Motion).
 */
export const tokens = {
  color: {
    bg: "var(--mdx-bg)",
    bgElevated: "var(--mdx-bg-elevated)",
    bgSubtle: "var(--mdx-bg-subtle)",
    fg: "var(--mdx-fg)",
    fgMuted: "var(--mdx-fg-muted)",
    fgSubtle: "var(--mdx-fg-subtle)",
    accent: "var(--mdx-accent)",
    accentMuted: "var(--mdx-accent-muted)",
    border: "var(--mdx-border)",
    borderStrong: "var(--mdx-border-strong)",
  },
  motion: {
    easeOut: "var(--mdx-ease-out)",
    easeInOut: "var(--mdx-ease-in-out)",
    durationFast: "var(--mdx-duration-fast)",
    durationBase: "var(--mdx-duration-base)",
    durationSlow: "var(--mdx-duration-slow)",
  },
  layout: {
    maxWidth: "var(--mdx-max-width)",
    contentPadding: "var(--mdx-content-padding)",
  },
} as const;

export type DesignTokens = typeof tokens;
