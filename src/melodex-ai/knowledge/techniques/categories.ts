/**
 * Broad buckets for the unified technique hierarchy.
 *
 * Articulations are techniques with category `articulation`—not a separate entity type.
 * Prefer existing categories; use `other` when nothing fits. Adding a category string
 * is a **minor** schema bump.
 */
export type TechniqueCategory =
  | 'articulation'
  | 'performance'
  | 'expression'
  | 'production'
  | 'ornament'
  | 'pedal'
  | 'other';

/**
 * Registry contract for technique catalogs (implementation later).
 */
export interface TechniqueCategoryRegistry {
  /** Known category strings for validation / UI. */
  categories: readonly TechniqueCategory[];
  /** Whether an arbitrary string is accepted as an extension category. */
  allowUnknownCategories: boolean;
}
