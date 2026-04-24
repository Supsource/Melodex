import { normalizeArrangement } from './project';
import { getTimelineRoleBucket, type TimelineRoleBucket } from './timelineRoles';
import { getTrackClips } from './tracks';
import type { Clip, MusicProject, Track } from './types';

export type TimelineValidationSeverity = 'warning';

export interface TimelineValidationIssue {
  severity: TimelineValidationSeverity;
  code: 'multiple_bass' | 'same_role_overlap';
  message: string;
  sectionId?: string;
  trackIds?: string[];
}

function clipTimeRange(clip: Clip): { start: number; end: number } {
  const start = clip.startBar;
  const end = clip.startBar + clip.lengthBars;
  return { start, end };
}

function rangesOverlap(a: { start: number; end: number }, b: { start: number; end: number }): boolean {
  return a.start < b.end && b.start < a.end;
}

const BASS_TYPES = new Set(['bass', 'sub_bass', 'synth_bass']);

function isBassTrack(track: Track): boolean {
  return getTimelineRoleBucket(track) === 'bass' || BASS_TYPES.has(track.type);
}

function shouldCheckRoleOverlap(bucket: TimelineRoleBucket): boolean {
  if (bucket === 'drums' || bucket === 'fx' || bucket === 'other') {
    return false;
  }
  return true;
}

export function validateArrangementClips(project: MusicProject): TimelineValidationIssue[] {
  const issues: TimelineValidationIssue[] = [];
  const sections = normalizeArrangement(project);
  const warnedSectionBass = new Set<string>();
  const warnedSectionRole = new Set<string>();

  for (const section of sections) {
    const secStart = section.startBar;
    const secEnd = section.startBar + section.length;

    const bassTracks = project.tracks.filter(isBassTrack);
    const bassClips: { trackId: string; range: { start: number; end: number } }[] = [];

    for (const track of bassTracks) {
      for (const clip of getTrackClips(track)) {
        const range = clipTimeRange(clip);
        if (range.end <= secStart || range.start >= secEnd) {
          continue;
        }
        bassClips.push({ trackId: track.id, range });
      }
    }

    if (!warnedSectionBass.has(section.id)) {
      for (let i = 0; i < bassClips.length; i++) {
        for (let j = i + 1; j < bassClips.length; j++) {
          const a = bassClips[i]!;
          const b = bassClips[j]!;
          if (a.trackId === b.trackId) {
            continue;
          }
          if (rangesOverlap(a.range, b.range)) {
            issues.push({
              severity: 'warning',
              code: 'multiple_bass',
              message: 'Multiple bass parts overlap in a section — consider muting or consolidating.',
              sectionId: section.id,
              trackIds: [a.trackId, b.trackId]
            });
            warnedSectionBass.add(section.id);
            break;
          }
        }
        if (warnedSectionBass.has(section.id)) {
          break;
        }
      }
    }

    const bucketToTracks = new Map<TimelineRoleBucket, Track[]>();
    for (const track of project.tracks) {
      const bucket = getTimelineRoleBucket(track);
      if (!shouldCheckRoleOverlap(bucket)) {
        continue;
      }
      const list = bucketToTracks.get(bucket) ?? [];
      list.push(track);
      bucketToTracks.set(bucket, list);
    }

    for (const [bucket, roleTracks] of bucketToTracks) {
      if (roleTracks.length < 2) {
        continue;
      }
      const roleKey = `${section.id}:${bucket}`;
      if (warnedSectionRole.has(roleKey)) {
        continue;
      }

      outer: for (let i = 0; i < roleTracks.length; i++) {
        for (let j = i + 1; j < roleTracks.length; j++) {
          const ta = roleTracks[i]!;
          const tb = roleTracks[j]!;

          for (const ca of getTrackClips(ta)) {
            const ra = clipTimeRange(ca);
            if (ra.end <= secStart || ra.start >= secEnd) {
              continue;
            }
            for (const cb of getTrackClips(tb)) {
              const rb = clipTimeRange(cb);
              if (rb.end <= secStart || rb.start >= secEnd) {
                continue;
              }
              if (rangesOverlap(ra, rb)) {
                issues.push({
                  severity: 'warning',
                  code: 'same_role_overlap',
                  message: `Two ${bucket} tracks overlap in this section.`,
                  sectionId: section.id,
                  trackIds: [ta.id, tb.id]
                });
                warnedSectionRole.add(roleKey);
                break outer;
              }
            }
          }
        }
      }
    }
  }

  return issues;
}
