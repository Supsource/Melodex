import {
  MELODEX_MUSICAL_MIME,
  musicalDragPayloadFromJson,
  parseMusicalDragPayload,
  type MusicalDragPayload
} from '@common/musicalContext';

export type LibraryDragPayload =
  | { type: 'midiclip'; id: string }
  | {
      type: 'sample';
      id: string;
      filePath?: string;
      name?: string;
      duration?: number;
    }
  | { type: 'pattern'; id: string };

export type StudioDragPayload = LibraryDragPayload | MusicalDragPayload;

export function setDragPayload(dataTransfer: DataTransfer, payload: StudioDragPayload): void {
  const raw = JSON.stringify(payload);
  try {
    dataTransfer.setData(MELODEX_MUSICAL_MIME, raw);
  } catch {
    /* some browsers reject custom MIME types */
  }
  dataTransfer.setData('application/json', raw);
  dataTransfer.setData('text/plain', raw);
  dataTransfer.effectAllowed = 'copy';
}

export function readDragPayload(dataTransfer: DataTransfer): StudioDragPayload | null {
  const raw =
    dataTransfer.getData(MELODEX_MUSICAL_MIME) ||
    dataTransfer.getData('application/json') ||
    dataTransfer.getData('text/plain');
  if (!raw) {
    return null;
  }
  const musical = musicalDragPayloadFromJson(raw);
  if (musical) {
    return musical;
  }
  try {
    const parsed = JSON.parse(raw) as LibraryDragPayload;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.type !== 'string') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function readMusicalDragPayload(dataTransfer: DataTransfer): MusicalDragPayload | null {
  const payload = readDragPayload(dataTransfer);
  if (!payload) {
    return null;
  }
  return parseMusicalDragPayload(payload);
}
