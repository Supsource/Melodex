import type { MusicProject } from '@common/types';
import { getDesktopApi } from '@/lib/ipc';
import { useAppStore } from '@/hooks/useAppStore';

let previewContext: AudioContext | null = null;
let previewSource: AudioBufferSourceNode | null = null;

export function stopReferencePreview(): void {
  if (!previewSource) {
    return;
  }
  try {
    previewSource.stop();
  } catch {
    /* already stopped */
  }
  previewSource.disconnect();
  previewSource = null;
}

function audioBytes(value: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(value.byteLength);
  copy.set(value);
  return copy.buffer;
}

export function latestArrangementSourcePath(project: MusicProject | null): string | null {
  const generations = project?.metadata.instrumentGenerations;
  if (!Array.isArray(generations)) {
    return null;
  }
  for (let index = generations.length - 1; index >= 0; index -= 1) {
    const record = generations[index];
    if (!record || typeof record !== 'object' || Array.isArray(record)) {
      continue;
    }
    const entry = record as { mode?: unknown; audioAssetPath?: unknown };
    if (entry.mode === 'full_arrangement' && typeof entry.audioAssetPath === 'string' && entry.audioAssetPath) {
      return entry.audioAssetPath;
    }
  }
  return null;
}

export async function playArrangementSource(path: string): Promise<void> {
  const store = useAppStore.getState();
  if (store.audioState.isPlaying) {
    await store.togglePlayback();
  }
  stopReferencePreview();
  const bytes = await getDesktopApi().audio.readAudioFile(path);
  if (!bytes || bytes.byteLength === 0) {
    useAppStore.setState({ statusLine: 'Source audio is unavailable.' });
    return;
  }
  previewContext ??= new AudioContext();
  if (previewContext.state === 'suspended') {
    await previewContext.resume();
  }
  const buffer = await previewContext.decodeAudioData(audioBytes(bytes));
  const source = previewContext.createBufferSource();
  source.buffer = buffer;
  source.connect(previewContext.destination);
  source.onended = () => {
    if (previewSource === source) {
      previewSource = null;
    }
  };
  source.start();
  previewSource = source;
  useAppStore.setState({ statusLine: 'Playing Lyria source audio.' });
}

export async function playArrangementMidi(): Promise<void> {
  stopReferencePreview();
  const store = useAppStore.getState();
  if (!store.audioState.isPlaying) {
    await store.togglePlayback();
  }
}
