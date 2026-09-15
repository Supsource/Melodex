/**
 * Melodex Studio design tokens.
 * Light marketing canvas with cyan brand accents.
 * CSS variables in globals.css are the source of truth.
 */
export const tokens = {
  color: {
    canvas: "var(--mdx-canvas)",
    surface: "var(--mdx-surface)",
    surfaceAlt: "var(--mdx-surface-alt)",
    ink: "var(--mdx-ink)",
    muted: "var(--mdx-muted)",
    hairline: "var(--mdx-hairline)",
    link: "var(--mdx-link)",
    accent: "var(--mdx-accent)",
    bg: "var(--mdx-bg)",
    bgElevated: "var(--mdx-bg-elevated)",
    bgSubtle: "var(--mdx-bg-subtle)",
    fg: "var(--mdx-fg)",
    fgMuted: "var(--mdx-fg-muted)",
    fgSubtle: "var(--mdx-fg-subtle)",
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
