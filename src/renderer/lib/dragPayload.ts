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

export function setDragPayload(dataTransfer: DataTransfer, payload: LibraryDragPayload): void {
  const raw = JSON.stringify(payload);
  dataTransfer.setData('application/json', raw);
  dataTransfer.setData('text/plain', raw);
  dataTransfer.effectAllowed = 'copy';
}

export function readDragPayload(dataTransfer: DataTransfer): LibraryDragPayload | null {
  const raw = dataTransfer.getData('application/json') || dataTransfer.getData('text/plain');
  if (!raw) {
    return null;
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
