/**
 * Reserved integer ranges for the canonical Melodex AI vocabulary.
 *
 * Active types live in low ranges. Future modalities occupy reserved blocks
 * so trainers can extend without renumbering the musical core.
 */
export const VocabRange = {
  /** Structural / special tokens. */
  Special: { start: 0, end: 99 },
  /** MIDI pitch 0–127 → typeId 100–227. */
  Pitch: { start: 100, end: 227 },
  /** MIDI velocity 0–127 → typeId 228–355. */
  Velocity: { start: 228, end: 355 },
  /** Typed value / reference tokens (payload carries exact value). */
  Value: { start: 400, end: 999 },
  /** Structural section markers for document layout. */
  Structure: { start: 1000, end: 1999 },

  /** Reserved — lyrics / text. */
  Lyrics: { start: 10_000, end: 10_999 },
  /** Reserved — automation lanes / breakpoints. */
  Automation: { start: 11_000, end: 11_999 },
  /** Reserved — audio asset references. */
  AudioRef: { start: 12_000, end: 12_999 },
  /** Reserved — plugin / FX parameters. */
  PluginParam: { start: 13_000, end: 13_999 },
  /** Reserved — AI editing actions. */
  EditAction: { start: 14_000, end: 14_999 },
} as const;

export type VocabRangeName = keyof typeof VocabRange;
