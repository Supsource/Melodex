/**
 * Branded dataset identity.
 *
 * Prefer stable dotted ids that never change with display names:
 * - `dataset.lakh_midi`
 * - `dataset.slakh2100`
 * - `dataset.proprietary.acme_studio_v3`
 */

declare const __brand: unique symbol;

type Brand<T, B extends string> = T & { readonly [__brand]: B };

export type DatasetId = Brand<string, 'DatasetId'>;

export function asDatasetId(value: string): DatasetId {
  return value as DatasetId;
}
