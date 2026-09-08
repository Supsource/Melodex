export type SfzLoopMode = 'no_loop' | 'loop_continuous' | 'one_shot';

export interface SfzRegion {
  sample: string;
  lokey: number;
  hikey: number;
  lovel: number;
  hivel: number;
  pitchKeycenter: number;
  ampVeltrack: number;
  loopMode: SfzLoopMode;
  loopStart: number;
  loopEnd: number;
  group: number;
  offBy: number;
  ampegAttack: number;
  ampegDecay: number;
  ampegSustain: number;
  ampegRelease: number;
  seqLength: number;
  seqPosition: number;
  volumeDb: number;
}

const DEFAULT_REGION: SfzRegion = {
  sample: '',
  lokey: 0,
  hikey: 127,
  lovel: 0,
  hivel: 127,
  pitchKeycenter: 60,
  ampVeltrack: 100,
  loopMode: 'no_loop',
  loopStart: 0,
  loopEnd: 0,
  group: 0,
  offBy: 0,
  ampegAttack: 0.001,
  ampegDecay: 0.0,
  ampegSustain: 100,
  ampegRelease: 0.08,
  seqLength: 1,
  seqPosition: 1,
  volumeDb: 0
};

function parseOpcodeValue(raw: string): string {
  return raw.trim().replace(/^"|"$/g, '');
}

function applyOpcode(target: SfzRegion, key: string, value: string): void {
  const n = Number(value);
  switch (key) {
    case 'sample':
      target.sample = value.replace(/\\/g, '/');
      break;
    case 'lokey':
      target.lokey = n;
      break;
    case 'hikey':
      target.hikey = n;
      break;
    case 'lovel':
      target.lovel = n;
      break;
    case 'hivel':
      target.hivel = n;
      break;
    case 'pitch_keycenter':
      target.pitchKeycenter = n;
      break;
    case 'key':
      target.lokey = n;
      target.hikey = n;
      target.pitchKeycenter = n;
      break;
    case 'amp_veltrack':
      target.ampVeltrack = n;
      break;
    case 'loop_mode':
      if (value === 'loop_continuous' || value === 'one_shot' || value === 'no_loop') {
        target.loopMode = value;
      }
      break;
    case 'loop_start':
      target.loopStart = n;
      break;
    case 'loop_end':
      target.loopEnd = n;
      break;
    case 'group':
      target.group = n;
      break;
    case 'off_by':
      target.offBy = n;
      break;
    case 'ampeg_attack':
      target.ampegAttack = n;
      break;
    case 'ampeg_decay':
      target.ampegDecay = n;
      break;
    case 'ampeg_sustain':
      target.ampegSustain = n;
      break;
    case 'ampeg_release':
      target.ampegRelease = n;
      break;
    case 'seq_length':
      target.seqLength = Math.max(1, Math.round(n));
      break;
    case 'seq_position':
      target.seqPosition = Math.max(1, Math.round(n));
      break;
    case 'volume':
      target.volumeDb = n;
      break;
    default:
      break;
  }
}

function parseHeaderBlock(text: string): Record<string, string> {
  const opcodes: Record<string, string> = {};
  const re = /([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*([^\s=]+(?:\s+(?![a-zA-Z_][a-zA-Z0-9_]*\s*=)[^\s=]+)*)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    opcodes[match[1]!.toLowerCase()] = parseOpcodeValue(match[2] ?? '');
  }
  return opcodes;
}

function applyOpcodes(target: SfzRegion, opcodes: Record<string, string>): void {
  for (const [key, value] of Object.entries(opcodes)) {
    applyOpcode(target, key, value);
  }
}

/** Parses a subset of SFZ used by the Melodex palette player. */
export function parseSfz(source: string): SfzRegion[] {
  const stripped = source.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const parts = stripped.split(/<(control|global|group|region)>/i);
  const regions: SfzRegion[] = [];
  let control: SfzRegion = { ...DEFAULT_REGION };
  let global: SfzRegion = { ...DEFAULT_REGION };
  let group: SfzRegion = { ...DEFAULT_REGION };

  for (let i = 1; i < parts.length; i += 2) {
    const header = (parts[i] ?? '').toLowerCase();
    const body = parts[i + 1] ?? '';
    const opcodes = parseHeaderBlock(body);

    if (header === 'control' || header === 'global') {
      applyOpcodes(header === 'control' ? control : global, opcodes);
      if (header === 'global') {
        global = { ...control, ...global };
      }
    } else if (header === 'group') {
      group = { ...control, ...global };
      applyOpcodes(group, opcodes);
    } else if (header === 'region') {
      const region = { ...control, ...global, ...group };
      applyOpcodes(region, opcodes);
      if (region.sample) {
        regions.push(region);
      }
    }
  }

  return regions;
}

export function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}
