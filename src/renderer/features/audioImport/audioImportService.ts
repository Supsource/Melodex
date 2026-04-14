import type { AudioImportResult, IpcResult } from '@common/types';
import { getDesktopApi } from '../../lib/ipc';

export async function importAudioFile(): Promise<IpcResult<AudioImportResult | null>> {
  const api = getDesktopApi();

  if (!api.audio) {
    return {
      success: false,
      data: null,
      message: 'Audio import is not available in browser mode.'
    };
  }

  return api.audio.importFile();
}

export async function startRemixAnalysis(result: AudioImportResult): Promise<void> {
  const api = getDesktopApi();

  if (!api.audio) {
    console.warn('[AudioImport] Remix analysis not available in browser mode.');
    return;
  }

  await api.audio.startRemixAnalysis(result);
}
