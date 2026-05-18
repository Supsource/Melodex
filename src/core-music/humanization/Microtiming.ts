import { deterministicUnit, deterministicRange } from '../prng';

export interface HumanizationOptions {
  timingJitter: number;
  velocityJitter: number;
  durationJitter: number;
  swingAmount: number;
  grooveTemplate: 'straight' | 'swung' | 'shuffle' | 'lazy';
}

export function humanizeNote(
  startBeat: number,
  duration: number,
  velocity: number,
  barStart: number,
  options: HumanizationOptions,
  seed: string,
): { startBeat: number; duration: number; velocity: number } {
  const beatInBar = startBeat - barStart;
  const isOffbeat = beatInBar % 1 !== 0;

  let timingOffset = 0;
  if (isOffbeat && options.swingAmount > 0) {
    timingOffset += options.swingAmount * 0.12;
  }

  if (options.timingJitter > 0) {
    timingOffset += deterministicRange(`${seed}:timing-${startBeat}`, -options.timingJitter, options.timingJitter);
  }

  const velocityVar = deterministicRange(`${seed}:vel-${startBeat}`, -options.velocityJitter, options.velocityJitter) * velocity;

  return {
    startBeat: Math.max(0, startBeat + timingOffset),
    duration: Math.max(0.05, duration + deterministicRange(`${seed}:dur-${startBeat}`, -options.durationJitter, options.durationJitter)),
    velocity: Math.min(1, Math.max(0.05, velocity + velocityVar)),
  };
}

export function applySectionHumanization(
  notes: { startBeat: number; duration: number; velocity: number }[],
  energy: number,
  sectionStartBar: number,
  seed: string,
): { startBeat: number; duration: number; velocity: number }[] {
  const options: HumanizationOptions = {
    timingJitter: 0.02 * (1 - energy * 0.5),
    velocityJitter: 0.08 * (1 - energy * 0.3),
    durationJitter: 0.01,
    swingAmount: energy > 0.7 ? 0.3 : 0.1,
    grooveTemplate: energy > 0.7 ? 'straight' : 'lazy',
  };

  return notes.map(n => {
    const barStart = Math.floor(n.startBeat / 4) * 4;
    return humanizeNote(n.startBeat, n.duration, n.velocity, barStart, options, `${seed}:hum-${n.startBeat}`);
  });
}
