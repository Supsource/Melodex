import type { MusicProject } from '@common/types';
import { getDesktopApi, hasElectronBridge } from '@/lib/ipc';
import {
  hydrateProjectFromStudioLibrary,
  type StudioLibraryHydrationInput
} from '../../musicLibrary/hydrateFromStudioLibrary';
import {
  catalogSize,
  formatStudioLibraryBlock,
  pickLibraryBundle,
  queryFromProject,
  selectHydrationClips
} from '../../musicLibrary/retrieveStudioLibrary';
import { polishGeneratedProject } from '../../services/mixBrain/polish';
import { LAUNCH_GENERATION_BASELINE } from '../../services/launchGenerationBaseline';

export interface PreparedStudioLibrary {
  hydration: StudioLibraryHydrationInput;
  promptBlock: string;
}

export async function prepareStudioLibrary(
  prompt: string,
  project: MusicProject
): Promise<PreparedStudioLibrary> {
  const query = queryFromProject(prompt, project);
  const instrumentCount = catalogSize();
  const empty: PreparedStudioLibrary = {
    hydration: { clips: [] },
    promptBlock: formatStudioLibraryBlock({
      instrumentCount,
      clipCount: 0,
      installed: false,
      bundle: pickLibraryBundle([], query)
    })
  };

  if (!hasElectronBridge()) {
    const bundle = pickLibraryBundle([], query);
    return {
      hydration: { clips: [] },
      promptBlock: formatStudioLibraryBlock({
        instrumentCount,
        clipCount: 0,
        installed: false,
        bundle
      })
    };
  }

  try {
    const api = getDesktopApi();
    const status = await api.content.midi.status();
    const metas = status.installed ? await api.content.midi.search('', null) : [];
    const bundle = pickLibraryBundle(metas, query);
    const selected = selectHydrationClips(metas, query, 4);
    const clips: StudioLibraryHydrationInput['clips'] = [];
    for (const meta of selected) {
      const detail = await api.content.midi.getClip(meta.id);
      if (detail && detail.notes.length > 0) {
        clips.push({ clip: detail.clip, notes: detail.notes });
      }
    }
    return {
      hydration: { clips },
      promptBlock: formatStudioLibraryBlock({
        instrumentCount,
        clipCount: status.clipCount,
        packVersion: status.packVersion,
        installed: status.installed,
        bundle
      })
    };
  } catch {
    return empty;
  }
}

export function applyPreparedStudioLibrary(
  project: MusicProject,
  prepared: PreparedStudioLibrary | undefined,
  prompt: string,
  trackIds?: readonly string[]
): MusicProject {
  if (LAUNCH_GENERATION_BASELINE) return project;
  if (!prepared || prepared.hydration.clips.length === 0) return project;
  const hydrated = hydrateProjectFromStudioLibrary(project, prepared.hydration, {
    prompt,
    seed: prompt,
    ...(trackIds ? { trackIds } : {})
  });
  if (hydrated === project) return project;
  if (LAUNCH_GENERATION_BASELINE) return hydrated;
  const genre =
    typeof hydrated.metadata?.style === 'string'
      ? hydrated.metadata.style
      : typeof project.metadata?.style === 'string'
        ? project.metadata.style
        : undefined;
  return polishGeneratedProject(hydrated, genre);
}

export async function prepareStudioLibraryForPlan(
  prompt: string,
  project: MusicProject,
  plan: { bpm?: unknown; key?: unknown; genre?: unknown; mood?: unknown }
): Promise<PreparedStudioLibrary> {
  const next: MusicProject = {
    ...project,
    bpm: typeof plan.bpm === 'number' ? plan.bpm : project.bpm,
    key: typeof plan.key === 'string' && plan.key.trim() ? plan.key : project.key,
    metadata: {
      ...project.metadata,
      ...(typeof plan.genre === 'string' ? { style: plan.genre } : {}),
      ...(typeof plan.mood === 'string' ? { mood: plan.mood } : {})
    }
  };
  return prepareStudioLibrary(prompt, next);
}
