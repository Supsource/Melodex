import type { KnowledgeRegistry } from '../../knowledge/relationships/graph';
import {
  asChordId,
  asKeyId,
  asScaleId,
  type ChordId,
  type KeyId,
  type ScaleId,
} from '../../knowledge/primitives/ids';
import type { PitchClass } from '../../knowledge/primitives/ranges';

const ROOT_TO_PC: Readonly<Record<string, number>> = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  Fb: 4,
  F: 5,
  'E#': 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
  Cb: 11,
};

/** Quality token → Knowledge chord id leaf (without `chord.`). */
const QUALITY_TO_CHORD: Readonly<Record<string, string>> = {
  maj: 'maj',
  major: 'maj',
  M: 'maj',
  '': 'maj',
  min: 'min',
  minor: 'min',
  m: 'min',
  dim: 'dim',
  o: 'dim',
  aug: 'aug',
  '+': 'aug',
  sus2: 'sus2',
  sus4: 'sus4',
  '5': 'power',
  power: 'power',
  maj7: 'maj7',
  M7: 'maj7',
  min7: 'min7',
  m7: 'min7',
  '7': 'dom7',
  dom7: 'dom7',
  m7b5: 'm7b5',
  halfdim: 'm7b5',
  dim7: 'dim7',
};

export interface MappedChordSymbol {
  readonly raw: string;
  readonly root?: PitchClass;
  readonly chordId?: ChordId;
  readonly qualityToken?: string;
  readonly bassHint?: string;
  readonly isNoChord: boolean;
}

export interface MappedKeySymbol {
  readonly raw: string;
  readonly root?: PitchClass;
  readonly keyId?: KeyId;
  readonly scaleId?: ScaleId;
  readonly mode?: 'major' | 'minor';
}

function splitRootQuality(symbol: string): {
  rootToken: string;
  qualityToken: string;
  bassHint?: string;
} | null {
  const raw = symbol.trim();
  if (!raw) return null;

  // Slash bass: F#:maj7/5
  let main = raw;
  let bassHint: string | undefined;
  const slash = raw.lastIndexOf('/');
  if (slash > 0) {
    main = raw.slice(0, slash);
    bassHint = raw.slice(slash + 1);
  }

  // Prefer Root:quality (POP909 style)
  const colon = main.indexOf(':');
  if (colon > 0) {
    return {
      rootToken: main.slice(0, colon),
      qualityToken: main.slice(colon + 1),
      ...(bassHint ? { bassHint } : {}),
    };
  }

  // Fallback Root + quality glued (Cmaj7, Bbmin)
  const m = /^([A-Ga-g](?:#|b)?)(.*)$/.exec(main);
  if (!m) return null;
  return {
    rootToken: m[1]!,
    qualityToken: m[2] || 'maj',
    ...(bassHint ? { bassHint } : {}),
  };
}

/**
 * Map a POP909 chord symbol onto Knowledge ids when possible.
 * Unknown qualities keep `romanOrFunction` path via {@link MappedChordSymbol.raw}.
 */
export function mapPop909ChordSymbol(
  symbol: string,
  knowledge: KnowledgeRegistry
): MappedChordSymbol {
  const raw = symbol.trim();
  const upper = raw.toUpperCase();
  if (upper === 'N' || upper === 'X' || upper === 'NC' || upper === 'NONE') {
    return { raw, isNoChord: true };
  }

  const parts = splitRootQuality(raw);
  if (!parts) {
    return { raw, isNoChord: false };
  }

  const rootPc = ROOT_TO_PC[parts.rootToken] ?? ROOT_TO_PC[capitalizeRoot(parts.rootToken)];
  const qualityKey = parts.qualityToken;
  const leaf =
    QUALITY_TO_CHORD[qualityKey] ??
    QUALITY_TO_CHORD[qualityKey.toLowerCase()] ??
    undefined;

  let chordId: ChordId | undefined;
  if (leaf) {
    const id = asChordId(`chord.${leaf}`);
    if (knowledge.getChord(id)) {
      chordId = id;
    }
  }

  return {
    raw,
    ...(rootPc !== undefined ? { root: rootPc as PitchClass } : {}),
    ...(chordId ? { chordId } : {}),
    ...(parts.qualityToken ? { qualityToken: parts.qualityToken } : {}),
    ...(parts.bassHint ? { bassHint: parts.bassHint } : {}),
    isNoChord: false,
  };
}

function capitalizeRoot(token: string): string {
  if (!token) return token;
  return token[0]!.toUpperCase() + token.slice(1);
}

/**
 * Map key symbols like `Gb:maj` / `A:min` onto catalog key ids when present.
 */
export function mapPop909KeySymbol(
  symbol: string,
  knowledge: KnowledgeRegistry
): MappedKeySymbol {
  const raw = symbol.trim();
  const parts = splitRootQuality(raw);
  if (!parts) {
    return { raw };
  }

  const rootPc = ROOT_TO_PC[parts.rootToken] ?? ROOT_TO_PC[capitalizeRoot(parts.rootToken)];
  const q = parts.qualityToken.toLowerCase();
  const mode: 'major' | 'minor' =
    q === 'min' || q === 'minor' || q === 'm' ? 'minor' : 'major';

  const rootName = normalizeRootName(parts.rootToken);
  const keyLeaf = `${rootName}_${mode}`;
  const keyId = asKeyId(`key.${keyLeaf}`);
  const resolved = knowledge.getKey(keyId) ? keyId : undefined;

  const scaleId =
    mode === 'major'
      ? asScaleId('scale.major')
      : asScaleId('scale.natural_minor');
  const scaleOk = knowledge.getScale(scaleId) ? scaleId : undefined;

  return {
    raw,
    ...(rootPc !== undefined ? { root: rootPc as PitchClass } : {}),
    ...(resolved ? { keyId: resolved } : {}),
    ...(scaleOk ? { scaleId: scaleOk } : {}),
    mode,
  };
}

function normalizeRootName(token: string): string {
  // Catalog uses e.g. C, A — not sharps in current pack; keep spelling for lookup.
  const t = capitalizeRoot(token);
  return t.replace('#', 's').replace('b', 'b');
}
