import type { KeyId, ScaleId } from '../primitives/ids';
import type { PitchClass } from '../primitives/ranges';

/**
 * Abstract key: tonic pitch-class + scale/mode reference.
 *
 * Does not encode a project key signature event—only knowledge identity.
 */
export interface KeyDefinition {
  id: KeyId;
  name: string;
  /** Tonic pitch-class where `0` = C. */
  tonic: PitchClass;
  /** Scale / mode that defines the pitch collection. */
  scaleId: ScaleId;
  /** Relative key (e.g. C major ↔ A minor), when defined. */
  relativeKeyId?: KeyId;
  /** Parallel key (e.g. C major ↔ C minor), when defined. */
  parallelKeyId?: KeyId;
  description?: string;
}
