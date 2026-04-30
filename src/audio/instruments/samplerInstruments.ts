import * as Tone from 'tone';

export interface SamplerVoice {
  noteOn: (midi: number, velocity: number, time: number) => void;
  noteOff: (midi: number, time: number) => void;
  dispose: () => void;
}

interface SamplerConfig {
  baseUrl: string;
  urls: Record<string, string>;
  release?: number;
}

const SAMPLER_CONFIGS: Record<string, SamplerConfig> = {
  grandPiano: {
    baseUrl: '/assets/samples/piano/salamander/',
    urls: {
      C2: 'C2v8.flac',
      E2: 'D#2v8.flac',
      G2: 'F#2v8.flac',
      C3: 'C3v8.flac',
      E3: 'D#3v8.flac',
      G3: 'F#3v8.flac',
      C4: 'C4v8.flac',
      E4: 'D#4v8.flac',
      G4: 'F#4v8.flac',
      C5: 'C5v8.flac'
    },
    release: 1.2
  }
};

const SAMPLER_FALLBACK_CONFIGS: Partial<Record<string, SamplerConfig[]>> = {
  // Some Salamander distributions expose only release layers in the root.
  // This fallback keeps piano playable while the user arranges full mapping.
  grandPiano: [
    {
      baseUrl: '/assets/samples/piano/salamander/',
      urls: {
        C2: 'rel74.flac',
        E2: 'rel74.flac',
        G2: 'rel74.flac',
        C3: 'rel74.flac',
        E3: 'rel74.flac',
        G3: 'rel74.flac',
        C4: 'rel74.flac',
        E4: 'rel74.flac',
        G4: 'rel74.flac',
        C5: 'rel74.flac'
      },
      release: 1.2
    }
  ]
};

const samplerCache = new Map<string, Promise<SamplerVoice | null>>();

function midiToNote(midi: number): string {
  return Tone.Frequency(midi, 'midi').toNote();
}

export async function getSamplerInstrument(instrumentId: string): Promise<SamplerVoice | null> {
  const config = SAMPLER_CONFIGS[instrumentId];
  if (!config) {
    return null;
  }

  const cached = samplerCache.get(instrumentId);
  if (cached) {
    return cached;
  }

  const pending = (async (): Promise<SamplerVoice | null> => {
    const candidates = [config, ...(SAMPLER_FALLBACK_CONFIGS[instrumentId] ?? [])];
    for (let index = 0; index < candidates.length; index += 1) {
      const candidate = candidates[index];
      if (!candidate) {
        continue;
      }
      try {
        const sampler = new Tone.Sampler({
          attack: 0.005,
          release: candidate.release ?? 0.9,
          baseUrl: candidate.baseUrl,
          urls: candidate.urls
        }).toDestination();

        await Tone.loaded();

        if (index > 0) {
          console.info(`[SamplerInstruments] Loaded fallback sampler config for "${instrumentId}".`);
        }

        return {
          noteOn: (midi, velocity, time) => {
            sampler.triggerAttack(midiToNote(midi), time, Math.max(0.05, Math.min(1, velocity)));
          },
          noteOff: (midi, time) => {
            sampler.triggerRelease(midiToNote(midi), time);
          },
          dispose: () => sampler.dispose()
        };
      } catch (error) {
        if (index === candidates.length - 1) {
          console.warn(`[SamplerInstruments] Failed to load sampler "${instrumentId}". Falling back.`, error);
        }
      }
    }
    return null;
  })();

  samplerCache.set(instrumentId, pending);
  return pending;
}
