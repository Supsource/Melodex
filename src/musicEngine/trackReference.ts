import type { TrackType } from '../common/types';

const INSTRUMENT_NAME_MAP: Record<string, { trackType: TrackType; name: string }> = {
  tabla: { trackType: 'percussion', name: 'Tabla' },
  dholak: { trackType: 'percussion', name: 'Dholak' },
  sitar: { trackType: 'sitar', name: 'Sitar' },
  sarangi: { trackType: 'strings', name: 'Sarangi' },
  bansuri: { trackType: 'lead', name: 'Bansuri' },
  tanpura: { trackType: 'ambient', name: 'Tanpura' },
  harmonium: { trackType: 'piano', name: 'Harmonium' },
  shehnai: { trackType: 'lead', name: 'Shehnai' },
  guitar: { trackType: 'guitar', name: 'Guitar' },
  acoustic_guitar: { trackType: 'acoustic_guitar', name: 'Acoustic Guitar' },
  electric_guitar: { trackType: 'electric_guitar', name: 'Electric Guitar' },
  piano: { trackType: 'piano', name: 'Piano' },
  rhodes: { trackType: 'piano', name: 'Rhodes' },
  synth: { trackType: 'synth', name: 'Synth' },
  pad: { trackType: 'pads', name: 'Pads' },
  pads: { trackType: 'pads', name: 'Pads' },
  strings: { trackType: 'strings', name: 'Strings' },
  violin: { trackType: 'violin', name: 'Violin' },
  cello: { trackType: 'cello', name: 'Cello' },
  flute: { trackType: 'lead', name: 'Flute' },
  brass: { trackType: 'lead', name: 'Brass' },
  sax: { trackType: 'lead', name: 'Saxophone' },
  saxophone: { trackType: 'lead', name: 'Saxophone' },
  lead: { trackType: 'lead', name: 'Lead' },
  pluck: { trackType: 'pluck', name: 'Pluck' },
  organ: { trackType: 'organ', name: 'Organ' },
  bass: { trackType: 'bass', name: 'Bass' },
  drums: { trackType: 'drums', name: 'Drums' },
  percussion: { trackType: 'percussion', name: 'Percussion' },
  ambient: { trackType: 'ambient', name: 'Ambient' },
  fx: { trackType: 'fx', name: 'FX' },
  vocals: { trackType: 'vocals', name: 'Vocals' },
  chords: { trackType: 'piano', name: 'Chords' },
  melody: { trackType: 'lead', name: 'Melody' },
};

/** Exact map lookup only — no substring matching (ids like tr-drums must not infer type). */
export function exactSemanticTrackType(token: string): TrackType | undefined {
  const key = token.toLowerCase().trim().replace(/[\s-]+/g, '_');
  return INSTRUMENT_NAME_MAP[key]?.trackType;
}

export function humanizeLabel(value: string): string {
  return value
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function normalizeTrackType(value: unknown): TrackType {
  if (typeof value !== 'string') {
    return 'other';
  }

  const lowered = value.toLowerCase();
  if (lowered.includes('sitar')) return 'sitar';
  if (lowered.includes('electric guitar')) return 'electric_guitar';
  if (lowered.includes('acoustic guitar') || (/\bfingerpick(?:ed)? guitar\b/.test(lowered) && !lowered.includes('electric'))) {
    return 'acoustic_guitar';
  }
  if (lowered.includes('bass guitar')) return 'bass';
  if (lowered.includes('drum') || lowered.includes('beat')) return 'drums';
  if (lowered.includes('perc') || lowered.includes('shaker') || lowered.includes('rim') || lowered.includes('tamb')) return 'percussion';
  if (lowered.includes('tabla') || lowered.includes('dholak') || lowered.includes('dhol')) return 'percussion';
  if (lowered.includes('bass')) return 'bass';
  if (lowered.includes('violin')) return 'violin';
  if (lowered.includes('cello')) return 'cello';
  if (lowered.includes('organ')) return 'organ';
  if (lowered.includes('harmonium')) return 'piano';
  if (lowered.includes('pluck')) return 'pluck';
  if (lowered.includes('piano') || lowered.includes('key') || lowered.includes('chord') || lowered.includes('rhodes') || lowered.includes('wurlitzer')) return 'piano';
  if (lowered.includes('pad')) return 'pads';
  if (lowered.includes('lead') || lowered.includes('melody') || lowered.includes('hook')) return 'lead';
  if (lowered.includes('guitar') || lowered.includes('strum')) return 'guitar';
  if (lowered.includes('bansuri') || lowered.includes('shehnai') || lowered.includes('sarangi')) return 'lead';
  if (lowered.includes('string')) return 'strings';
  if (lowered.includes('ambient') || lowered.includes('atmos') || lowered.includes('drone') || lowered.includes('tanpura')) return 'ambient';
  if (lowered.includes('vocal')) return 'vocals';
  if (lowered.includes('fx') || lowered.includes('texture')) return 'fx';
  if (lowered.includes('synth')) return 'synth';
  if (lowered.includes('flute') || lowered.includes('sax') || lowered.includes('brass')) return 'lead';
  return 'other';
}

export function inferTrackRole(instrument: string): { trackType: TrackType; name: string } {
  const lowered = instrument.toLowerCase().replace(/[_-]/g, ' ');
  if (/\bsitar\b/.test(lowered)) {
    return { trackType: 'sitar', name: 'Sitar' };
  }
  if (/\belectric guitar\b/.test(lowered)) {
    return { trackType: 'electric_guitar', name: 'Electric Guitar' };
  }
  if (
    /\bacoustic guitar\b/.test(lowered)
    || /\bsteel(?: string)? guitar\b/.test(lowered)
    || (/\bfingerpick(?:ed)? guitar\b/.test(lowered) && !/\belectric\b/.test(lowered))
  ) {
    return { trackType: 'acoustic_guitar', name: 'Acoustic Guitar' };
  }
  const exactMatch = INSTRUMENT_NAME_MAP[lowered.replace(/\s+/g, '_')];
  if (exactMatch) {
    return exactMatch;
  }

  for (const [key, value] of Object.entries(INSTRUMENT_NAME_MAP)) {
    if (lowered.includes(key.replace(/_/g, ' '))) {
      return value;
    }
  }

  return { trackType: normalizeTrackType(instrument), name: humanizeLabel(instrument) };
}

export interface ResolvedTrackTarget {
  trackType: TrackType;
  displayName?: string;
  instrumentHint?: string;
}

function impliedInstrumentHint(trackType: TrackType, source: string): string | undefined {
  if (trackType === 'sitar' || /\bsitar\b/i.test(source)) {
    return 'sitar';
  }
  if (trackType === 'acoustic_guitar' || /\bacoustic guitar\b/i.test(source) || /\bfingerpick(?:ed)? guitar\b/i.test(source)) {
    return 'guitar_acoustic';
  }
  return undefined;
}

export function resolveTrackTarget(target: unknown): ResolvedTrackTarget {
  if (typeof target === 'string' && target.trim()) {
    const inferred = inferTrackRole(target.trim());
    const instrumentHint = impliedInstrumentHint(inferred.trackType, target);
    return {
      trackType: inferred.trackType,
      displayName: inferred.name,
      ...(instrumentHint ? { instrumentHint } : {}),
    };
  }

  if (typeof target === 'object' && target !== null) {
    const obj = target as Record<string, unknown>;
    const typeSource = obj.type ?? obj.trackType ?? obj.instrument;
    const instrumentHint = typeof obj.instrumentHint === 'string' ? obj.instrumentHint : undefined;

    if (typeof typeSource === 'string' && typeSource.trim()) {
      const inferred = inferTrackRole(typeSource.trim());
      const hintSource = `${typeSource} ${instrumentHint ?? ''}`;
      const hint = instrumentHint ?? impliedInstrumentHint(inferred.trackType, hintSource);
      if (hint === 'sitar' || inferred.trackType === 'sitar' || /\bsitar\b/i.test(hintSource)) {
        return {
          trackType: 'sitar',
          displayName: 'Sitar',
          instrumentHint: 'sitar',
        };
      }
      if (
        hint === 'guitar_acoustic'
        || inferred.trackType === 'acoustic_guitar'
        || /\bacoustic guitar\b/i.test(hintSource)
        || (/\bfingerpick(?:ed)? guitar\b/i.test(hintSource) && !/\belectric guitar\b/i.test(hintSource))
      ) {
        return {
          trackType: 'acoustic_guitar',
          displayName: 'Acoustic Guitar',
          instrumentHint: 'guitar_acoustic',
        };
      }
      return {
        trackType: inferred.trackType,
        displayName: instrumentHint ? humanizeLabel(instrumentHint) : inferred.name,
        ...(instrumentHint ? { instrumentHint } : {}),
      };
    }

    if (instrumentHint) {
      const inferred = inferTrackRole(instrumentHint);
      return {
        trackType: inferred.trackType,
        displayName: humanizeLabel(instrumentHint),
        instrumentHint,
      };
    }
  }

  return { trackType: 'other' };
}

export function resolveTrackReferenceFromParameters(parameters: Record<string, unknown>): ResolvedTrackTarget {
  const instrumentText = [
    parameters.instrument,
    parameters.instrumentHint,
    parameters.trackName,
    parameters.trackType,
  ]
    .map((value) => (typeof value === 'string' ? value : ''))
    .join(' ');
  if (/\bsitar\b/i.test(instrumentText)) {
    return {
      trackType: 'sitar',
      displayName: 'Sitar',
      instrumentHint: 'sitar',
    };
  }
  if (
    /\bacoustic guitar\b/i.test(instrumentText)
    || instrumentText.includes('guitar_acoustic')
    || (/\bfingerpick(?:ed)? guitar\b/i.test(instrumentText) && !/\belectric guitar\b/i.test(instrumentText))
  ) {
    return {
      trackType: 'acoustic_guitar',
      displayName: 'Acoustic Guitar',
      instrumentHint: 'guitar_acoustic',
    };
  }
  if (typeof parameters.trackType === 'string' && parameters.trackType.trim()) {
    const resolved = resolveTrackTarget(parameters.trackType);
    if (typeof parameters.trackName === 'string' && parameters.trackName.trim()) {
      return { ...resolved, displayName: parameters.trackName.trim() };
    }
    return resolved;
  }

  if (parameters.instrument !== undefined) {
    const resolved = resolveTrackTarget(parameters.instrument);
    if (typeof parameters.trackName === 'string' && parameters.trackName.trim()) {
      return { ...resolved, displayName: parameters.trackName.trim() };
    }
    return resolved;
  }

  if (typeof parameters.trackName === 'string' && parameters.trackName.trim()) {
    return resolveTrackTarget(parameters.trackName);
  }

  return { trackType: 'other' };
}

/** Flatten AI instrument objects into canonical trackType / trackName / instrumentHint fields. */
export function normalizeInstrumentActionParameters(
  parameters: Record<string, unknown>
): Record<string, unknown> {
  const resolved = resolveTrackReferenceFromParameters(parameters);
  const normalized: Record<string, unknown> = { ...parameters };

  if (resolved.trackType !== 'other') {
    normalized.trackType = resolved.trackType;
  }
  if (resolved.displayName && typeof normalized.trackName !== 'string') {
    normalized.trackName = resolved.displayName;
  }
  if (resolved.instrumentHint) {
    normalized.instrumentHint = resolved.instrumentHint;
  }

  if (typeof parameters.instrument === 'object' && parameters.instrument !== null) {
    const instrument = parameters.instrument as Record<string, unknown>;
    if (typeof instrument.style === 'string' && typeof normalized.style !== 'string') {
      normalized.style = instrument.style;
    }
    if (typeof instrument.sync === 'string' && typeof normalized.sync !== 'string') {
      normalized.sync = instrument.sync;
    }
    if (typeof instrument.density === 'number' && typeof normalized.noteDensity !== 'number') {
      normalized.noteDensity = instrument.density;
    }
    if (typeof instrument.voicing === 'string' && typeof normalized.voicing !== 'string') {
      normalized.voicing = instrument.voicing;
    }
  }

  return normalized;
}
