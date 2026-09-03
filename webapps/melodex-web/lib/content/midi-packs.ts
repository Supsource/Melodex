const MIDI_CORE_PACK_ID = "midi-core";

function contentBaseUrl(): string {
  return (process.env.MELODEX_CONTENT_BASE_URL ?? "").replace(/\/+$/, "");
}

function contentPathVersion(): number {
  return Number(process.env.MELODEX_MIDI_CORE_VERSION ?? "1");
}

function packVersion(): number {
  const explicit = process.env.MELODEX_MIDI_CORE_PACK_VERSION;
  if (explicit && explicit.trim().length > 0) {
    return Number(explicit);
  }
  return contentPathVersion();
}

export type MidiPackListItem = {
  packId: string;
  latestVersion: number;
  clipCount: number;
  title: string;
  byteSize: number;
};

export type MidiPackDetail = {
  packId: string;
  packVersion: number;
  clipCount: number;
  changelog: string;
  manifestUrl: string;
  packUrl: string;
  sha256: string;
  byteSize: number;
  title: string;
};

export function midiCorePackDetail(): MidiPackDetail {
  const base = contentBaseUrl();
  const pathVersion = contentPathVersion();
  const prefix = base
    ? `${base}/content/midi/${MIDI_CORE_PACK_ID}/v${pathVersion}`
    : `/content/midi/${MIDI_CORE_PACK_ID}/v${pathVersion}`;
  return {
    packId: MIDI_CORE_PACK_ID,
    packVersion: packVersion(),
    clipCount: Number(process.env.MELODEX_MIDI_CORE_CLIP_COUNT ?? "0"),
    changelog: process.env.MELODEX_MIDI_CORE_CHANGELOG ?? "Initial midi-core library",
    manifestUrl: `${prefix}/manifest.json`,
    packUrl: `${prefix}/pack.zip`,
    sha256: (process.env.MELODEX_MIDI_CORE_SHA256 ?? "").toLowerCase(),
    byteSize: Number(process.env.MELODEX_MIDI_CORE_BYTE_SIZE ?? "0"),
    title: "MIDI Core"
  };
}

export function listMidiContentPacks(): MidiPackListItem[] {
  const detail = midiCorePackDetail();
  return [
    {
      packId: detail.packId,
      latestVersion: detail.packVersion,
      clipCount: detail.clipCount,
      title: detail.title,
      byteSize: detail.byteSize
    }
  ];
}

export function getMidiContentPack(packId: string): MidiPackDetail | null {
  if (packId !== MIDI_CORE_PACK_ID) {
    return null;
  }
  return midiCorePackDetail();
}
