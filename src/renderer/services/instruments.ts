import * as Tone from 'tone';
import type { TrackType } from '@common/types';

export function createInstrument(type: TrackType): any {
    const destination = Tone.getDestination();
    let instrument: any;

    switch (type) {
        // DRUMS
        case 'kick':
            instrument = new Tone.MembraneSynth({
                pitchDecay: 0.05,
                octaves: 4,
                oscillator: { type: 'sine' },
                envelope: { attack: 0.001, decay: 0.4, sustain: 0.01, release: 1.4 }
            });
            break;

        case 'snare':
            instrument = new Tone.NoiseSynth({
                noise: { type: 'white' },
                envelope: { attack: 0.001, decay: 0.2, sustain: 0, release: 0.2 }
            });
            break;

        case 'hihat':
            instrument = new Tone.MetalSynth({
                envelope: { attack: 0.001, decay: 0.1, release: 0.01 },
                harmonicity: 5.1,
                modulationIndex: 32,
                resonance: 4000
            });
            break;

        case 'clap':
            instrument = new Tone.NoiseSynth({
                noise: { type: 'white' },
                envelope: { attack: 0.005, decay: 0.1, sustain: 0, release: 0.1 }
            });
            break;

        case 'percussion':
            instrument = new Tone.MembraneSynth({
                pitchDecay: 0.01,
                octaves: 2,
                envelope: { attack: 0.005, decay: 0.1, sustain: 0.01, release: 0.1 }
            });
            break;

        case 'drums':
            // Fallback or generic drums track type could use a MembraneSynth or play mixed parts.
            // Returning MembraneSynth per guidelines
            instrument = new Tone.MembraneSynth();
            break;

        // BASS
        case 'bass':
            instrument = new Tone.MonoSynth({
                oscillator: { type: 'square' },
                envelope: { attack: 0.05, decay: 0.3, sustain: 0.4, release: 0.8 }
            });
            break;

        case 'sub_bass':
            instrument = new Tone.MonoSynth({
                oscillator: { type: 'sine' },
                filter: { type: 'lowpass', frequency: 80, Q: 1 },
                envelope: { attack: 0.1, decay: 0.3, sustain: 0.8, release: 1.2 }
            });
            break;

        case 'synth_bass':
            instrument = new Tone.MonoSynth({
                oscillator: { type: 'sawtooth' },
                envelope: { attack: 0.01, decay: 0.2, sustain: 0.5, release: 0.5 },
                filterEnvelope: { attack: 0.01, decay: 0.2, sustain: 0.5, release: 0.5, baseFrequency: 100, octaves: 3 }
            });
            break;

        // KEYS
        case 'piano':
            instrument = new Tone.PolySynth(Tone.Synth, {
                oscillator: { type: 'triangle' },
                envelope: { attack: 0.01, decay: 0.3, sustain: 0.3, release: 1.5 }
            });
            break;

        case 'electric_piano':
            instrument = new Tone.PolySynth(Tone.Synth, {
                oscillator: { type: 'sine' },
                envelope: { attack: 0.02, decay: 0.5, sustain: 0.4, release: 1.2 }
            });
            break;

        case 'organ':
            instrument = new Tone.PolySynth(Tone.AMSynth, {
                harmonicity: 2,
                envelope: { attack: 0.05, decay: 0.1, sustain: 0.8, release: 0.5 }
            });
            break;

        // GUITARS
        case 'guitar':
            instrument = new Tone.PolySynth(Tone.PluckSynth as any, {
                attackNoise: 1,
                dampening: 4000,
                resonance: 0.9
            } as any);
            break;

        case 'acoustic_guitar':
            instrument = new Tone.PluckSynth({
                attackNoise: 2,
                dampening: 3000,
                resonance: 0.95
            });
            break;

        case 'electric_guitar':
            instrument = new Tone.PolySynth(Tone.FMSynth, {
                harmonicity: 3,
                modulationIndex: 10,
                envelope: { attack: 0.05, decay: 0.3, sustain: 0.6, release: 1.2 }
            });
            break;

        // STRINGS
        case 'strings':
            instrument = new Tone.PolySynth(Tone.Synth, {
                oscillator: { type: 'sawtooth' },
                envelope: { attack: 0.6, decay: 0.4, sustain: 0.8, release: 2 }
            });
            break;

        case 'violin':
            instrument = new Tone.Synth({
                oscillator: { type: 'sawtooth' },
                envelope: { attack: 0.3, decay: 0.2, sustain: 0.6, release: 1.5 }
            });
            break;

        case 'cello':
            instrument = new Tone.MonoSynth({
                oscillator: { type: 'square' },
                filter: { type: 'lowpass', frequency: 2000, Q: 1 },
                envelope: { attack: 0.5, decay: 0.3, sustain: 0.8, release: 2 }
            });
            break;

        // PADS
        case 'pads':
            instrument = new Tone.PolySynth(Tone.Synth, {
                oscillator: { type: 'triangle' },
                envelope: { attack: 1, decay: 0.5, sustain: 0.8, release: 3 }
            });
            break;

        case 'ambient_pad':
            instrument = new Tone.PolySynth(Tone.Synth, {
                oscillator: { type: 'sine' },
                envelope: { attack: 2, decay: 1, sustain: 1, release: 4 }
            });
            break;

        case 'choir_pad':
            instrument = new Tone.PolySynth(Tone.AMSynth, {
                harmonicity: 1.5,
                envelope: { attack: 1.5, decay: 1, sustain: 0.9, release: 3 }
            });
            break;

        // LEADS
        case 'lead':
            instrument = new Tone.Synth({
                oscillator: { type: 'square' },
                envelope: { attack: 0.05, decay: 0.2, sustain: 0.3, release: 0.5 }
            });
            break;

        case 'synth_lead':
            instrument = new Tone.FMSynth({
                harmonicity: 2,
                modulationIndex: 15,
                envelope: { attack: 0.02, decay: 0.1, sustain: 0.5, release: 0.3 }
            });
            break;

        case 'pluck':
            instrument = new Tone.PluckSynth({
                attackNoise: 1.5,
                dampening: 2000,
                resonance: 0.8
            });
            break;

        // FX
        case 'fx':
        case 'riser':
            instrument = new Tone.NoiseSynth({
                noise: { type: 'white' },
                envelope: { attack: 3, decay: 0.1, sustain: 1, release: 0.1 }
            });
            break;

        case 'impact':
            instrument = new Tone.MembraneSynth({
                pitchDecay: 0.1,
                octaves: 10,
                oscillator: { type: 'square' },
                envelope: { attack: 0.001, decay: 0.8, sustain: 0.01, release: 0.8 }
            });
            break;

        case 'noise':
            instrument = new Tone.NoiseSynth({
                noise: { type: 'pink' },
                envelope: { attack: 0.1, decay: 0.5, sustain: 0, release: 0.5 }
            });
            break;

        default:
            instrument = new Tone.Synth();
            break;
    }

    // Connect to the master destination
    return instrument.connect(destination);
}
