/**
 * Executes locally routed Copilot commands (no LLM). Returns updated project + UI hints.
 */

import { defaultInstrumentForTrackType } from '@common/audio';
import { getSectionLastInclusiveBar } from '@common/project';
import { getTrackClips, syncProjectTracks } from '@common/tracks';
import type { ArrangementSection, MusicProject, MusicStyle, Track } from '@common/types';
import { registryInstrumentIdForGmProgram } from '../composition/instrumentSelector';
import type { RoutedAiCommand } from './aiCommandRouter';
import { resolveGmProgramFromInstrumentName } from './aiCommandRouter';
import { executeAIPlan } from './aiPlan';
import type { ApplyActionsOptions } from './projectComposer';
import { inferSectionTypeFromPrompt } from '../music-ops/scope';
import { generateProjectMidi } from './midiGenerator';

export type LocalCommandRunResult = {
  project: MusicProject;
  assistantSummary: string;
  /** Set timeline + transport loop to this half-open bar range [start, end). */
  loopRegionBars?: { startBar: number; endBar: number } | null;
  /** Start/stop transport after applying project. */
  transport?: 'play' | 'stop';
};

function clone<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T;
}

function projectStyle(project: MusicProject): MusicStyle {
  const s = project.metadata.style;
  return typeof s === 'string' && s.length > 0 ? (s as MusicStyle) : 'lofi';
}

function projectMood(project: MusicProject): 'chill' | 'focused' | 'emotional' | 'energetic' {
  const m = project.metadata.mood;
  return m === 'focused' || m === 'emotional' || m === 'energetic' ? m : 'chill';
}

function matchTrackByQuery(tracks: Track[], query: string): Track | undefined {
  const q = query.trim().toLowerCase();
  if (!q) {
    return undefined;
  }

  const scored = tracks.map((t) => {
    const name = t.name.toLowerCase();
    const type = t.type.toLowerCase();
    const gm = t.gmProgram ?? t.midiData?.gmProgram;
    let score = 0;
    if (name === q) score = 100;
    else if (name.includes(q)) score = 80;
    else if (q.includes(name) && name.length > 2) score = 70;
    else if (type.includes(q) || q.includes(type)) score = 60;
    else if (q === 'drums' && type.includes('drum')) score = 75;
    else if (q === 'strings' && (type.includes('string') || type === 'violin' || type === 'cello')) score = 75;

    const resolved = resolveGmProgramFromInstrumentName(q);
    if (resolved && gm === resolved.gmProgram) {
      score = Math.max(score, 90);
    }

    return { t, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored[0] && scored[0].score >= 40 ? scored[0].t : undefined;
}

function recipeFromProject(project: MusicProject) {
  const progression = project.metadata.chordProgression;
  return {
    ...(Array.isArray(progression) ? { progression: progression as string[] } : {}),
    ...(typeof project.metadata.chordStyle === 'string' ? { chordStyle: project.metadata.chordStyle } : {}),
    ...(typeof project.metadata.bassStyle === 'string' ? { bassStyle: project.metadata.bassStyle } : {}),
    ...(typeof project.metadata.padStyle === 'string' ? { padStyle: project.metadata.padStyle } : {})
  };
}

function loopHalfOpenForSection(
  project: MusicProject,
  section: ArrangementSection
): { startBar: number; endBar: number } | null {
  const matches = project.arrangement.filter((s) => s.type === section);
  if (matches.length === 0) {
    return null;
  }
  const first = matches.reduce((a, b) => (a.startBar <= b.startBar ? a : b));
  const last = matches.reduce((a, b) =>
    getSectionLastInclusiveBar(a) >= getSectionLastInclusiveBar(b) ? a : b
  );
  return {
    startBar: first.startBar,
    endBar: getSectionLastInclusiveBar(last) + 1
  };
}

function withLocalSignal(options: ApplyActionsOptions, signal?: AbortSignal): ApplyActionsOptions {
  return signal ? { ...options, signal } : options;
}

export async function runLocalAiCommand(
  cmd: RoutedAiCommand,
  project: MusicProject,
  userPrompt: string,
  signal?: AbortSignal
): Promise<LocalCommandRunResult> {
  let next = clone(project);
  let assistantSummary = '';
  let loopRegionBars: { startBar: number; endBar: number } | null | undefined;
  let transport: 'play' | 'stop' | undefined;

  switch (cmd.kind) {
    case 'delegate_llm':
    case 'unknown':
    case 'undo_last':
    case 'redo_last':
      throw new Error('Not a local command');

    case 'set_bpm': {
      const before = next.bpm;
      const exec = executeAIPlan(
        next,
        [{ type: 'change_tempo', parameters: { bpm: cmd.bpm }, reasoning: 'User tempo change' }],
        withLocalSignal({ historyLabel: `BPM ${cmd.bpm}`, userPrompt }, signal)
      );
      next = exec.project;
      assistantSummary = `Set tempo to **${cmd.bpm} BPM** (was ${before}). Clips were regenerated where required.`;
      break;
    }

    case 'nudge_bpm': {
      const target = Math.max(40, Math.min(240, Math.round(next.bpm + cmd.delta)));
      const exec = executeAIPlan(
        next,
        [{ type: 'change_tempo', parameters: { bpm: target }, reasoning: 'User nudge tempo' }],
        withLocalSignal({ historyLabel: `BPM ${target}`, userPrompt }, signal)
      );
      next = exec.project;
      assistantSummary = `Adjusted tempo to **${target} BPM**.`;
      break;
    }

    case 'boost_chorus_energy': {
      const bars = new Set<number>();
      for (const sec of next.arrangement.filter((s) => s.type === 'chorus')) {
        for (let b = sec.startBar; b <= getSectionLastInclusiveBar(sec); b += 1) {
          bars.add(b);
        }
      }
      next = syncProjectTracks({
        ...next,
        tracks: next.tracks.map((track) => {
          const clips = getTrackClips(track).map((clip) => {
            if (!bars.has(clip.startBar)) {
              return clip;
            }
            return {
              ...clip,
              notes: clip.notes.map((n) => {
                const v01 = n.velocity > 1 ? n.velocity / 127 : n.velocity;
                const boosted = Math.max(0.12, Math.min(1, v01 * cmd.factor));
                return {
                  ...n,
                  velocity: Math.max(1, Math.min(127, Math.round(boosted * 127)))
                };
              })
            };
          });
          return {
            ...track,
            midiData: { ...(track.midiData ?? { clips: [] }), clips }
          };
        })
      });
      assistantSummary = 'Boosted **chorus** clip velocities for more intensity.';
      break;
    }

    case 'mute_track': {
      const t = matchTrackByQuery(next.tracks, cmd.query);
      if (!t) {
        throw new Error(`No track matched “${cmd.query}”.`);
      }
      next = {
        ...next,
        tracks: next.tracks.map((tr) => (tr.id === t.id ? { ...tr, muted: true } : tr))
      };
      assistantSummary = `Muted **${t.name}**.`;
      break;
    }

    case 'solo_track': {
      const t = matchTrackByQuery(next.tracks, cmd.query);
      if (!t) {
        throw new Error(`No track matched “${cmd.query}”.`);
      }
      next = {
        ...next,
        tracks: next.tracks.map((tr) => ({
          ...tr,
          solo: tr.id === t.id
        }))
      };
      assistantSummary = `Solo **${t.name}**.`;
      break;
    }

    case 'unsolo_all': {
      next = {
        ...next,
        tracks: next.tracks.map((tr) => ({ ...tr, solo: false }))
      };
      assistantSummary = 'Cleared solo on all tracks.';
      break;
    }

    case 'remove_track': {
      const t = matchTrackByQuery(next.tracks, cmd.query);
      if (!t) {
        throw new Error(`No track matched “${cmd.query}”.`);
      }
      next = { ...next, tracks: next.tracks.filter((tr) => tr.id !== t.id) };
      assistantSummary = `Removed **${t.name}**.`;
      break;
    }

    case 'play_section': {
      const loop = loopHalfOpenForSection(next, cmd.section);
      if (!loop) {
        throw new Error(`No “${cmd.section}” section in the arrangement.`);
      }
      loopRegionBars = loop;
      transport = 'play';
      assistantSummary = `Looping **${cmd.section}** (bars ${loop.startBar}–${loop.endBar - 1}) and starting playback.`;
      break;
    }

    case 'stop_transport': {
      assistantSummary = 'Stopping playback.';
      transport = 'stop';
      break;
    }

    case 'start_transport': {
      assistantSummary = 'Starting playback.';
      transport = 'play';
      break;
    }

    case 'regenerate_bass': {
      const bass = next.tracks.find(
        (tr) => tr.type === 'bass' || tr.type === 'sub_bass' || tr.type === 'synth_bass'
      );
      if (!bass) {
        throw new Error('No bass track found to regenerate.');
      }
      next = generateProjectMidi(next, {
        style: projectStyle(next),
        mood: projectMood(next),
        harmonicStyle: 'standard',
        intensity: typeof next.metadata.intensity === 'number' ? next.metadata.intensity : 0.75,
        noteDensity: typeof next.metadata.noteDensity === 'number' ? next.metadata.noteDensity : 0.58,
        drumComplexity: 0.65,
        recipe: recipeFromProject(next),
        generationToken: `local:${Date.now()}`,
        userPrompt,
        targetTrackIds: [bass.id]
      });
      assistantSummary = `Regenerated MIDI for **${bass.name}**.`;
      break;
    }

    case 'add_melody_instrument': {
      const gm = cmd.gmProgram ?? resolveGmProgramFromInstrumentName(cmd.instrumentName)?.gmProgram;
      const instrumentId =
        typeof gm === 'number'
          ? registryInstrumentIdForGmProgram(gm, cmd.trackType)
          : defaultInstrumentForTrackType(cmd.trackType);

      const requested = inferSectionTypeFromPrompt(userPrompt, next);
      const matched = requested
        ? next.arrangement.find((section) => section.type === requested)
        : undefined;
      const section: ArrangementSection = matched?.type ?? next.arrangement[0]?.type ?? 'verse';

      const exec = executeAIPlan(
        next,
        [
          {
            type: 'add_instrument',
            parameters: {
              allocation: 'create',
              trackType: cmd.trackType,
              trackName: cmd.instrumentName,
              section
            },
            reasoning: 'User requested new instrument'
          }
        ],
        withLocalSignal({ historyLabel: `Add ${cmd.instrumentName}`, userPrompt }, signal)
      );
      next = exec.project;

      const byName = next.tracks.find((tr) => tr.name === cmd.instrumentName);
      const target = byName ?? next.tracks[next.tracks.length - 1];
      if (target && typeof gm === 'number') {
        next = {
          ...next,
          tracks: next.tracks.map((tr) =>
            tr.id === target.id
              ? {
                  ...tr,
                  gmProgram: gm,
                  instrumentId,
                  midiData: { ...(tr.midiData ?? { clips: [] }), gmProgram: gm }
                }
              : tr
          )
        };
      }

      assistantSummary = `Added **${cmd.instrumentName}**${
        typeof gm === 'number' ? ` (GM ${gm})` : ''
      } in **${section}**.`;
      break;
    }

    default:
      throw new Error('Unhandled local command');
  }

  return {
    project: { ...next, updatedAt: new Date().toISOString() },
    assistantSummary,
    ...(loopRegionBars !== undefined ? { loopRegionBars } : {}),
    ...(transport !== undefined ? { transport } : {})
  };
}
