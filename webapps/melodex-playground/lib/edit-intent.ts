import type { MusicAction } from "../../../src/common/types";
import { applyPatchToIntent, interpretNaturalLanguage } from "../../../src/core-music/patch/PatchEngine";
import type { AiPatch, InstrumentRole, SongIntent } from "../../../src/core-music/types";

import { PLAYGROUND_MAX_TRACKS, PLAYGROUND_ROLE_PRIORITY } from "./playground-limits";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function readNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function capInstrumentRoles(roles: InstrumentRole[]): InstrumentRole[] {
  if (roles.length <= PLAYGROUND_MAX_TRACKS) {
    return roles;
  }
  const ranked = [...roles].sort((left, right) => {
    const leftRank = PLAYGROUND_ROLE_PRIORITY.indexOf(left.role as (typeof PLAYGROUND_ROLE_PRIORITY)[number]);
    const rightRank = PLAYGROUND_ROLE_PRIORITY.indexOf(right.role as (typeof PLAYGROUND_ROLE_PRIORITY)[number]);
    return (leftRank === -1 ? 99 : leftRank) - (rightRank === -1 ? 99 : rightRank);
  });
  return ranked.slice(0, PLAYGROUND_MAX_TRACKS);
}

function playgroundPatches(prompt: string): AiPatch[] {
  const lower = prompt.toLowerCase();
  const patches: AiPatch[] = [];

  if (/\b(punchier|punchy|punch|harder)\b/.test(lower)) {
    patches.push({
      type: "global_patch",
      operations: ["increase_energy", "increase_density", "more_rhythmic"],
      parameters: { amount: 0.28 },
    });
  }

  if (/\b(warmer|warm)\b/.test(lower) && /\bbass\b/.test(lower)) {
    patches.push({
      type: "global_patch",
      operations: ["decrease_energy"],
      parameters: { amount: 0.05 },
    });
  }

  if (/\b(energetic|energy|livelier|livelier)\b/.test(lower)) {
    patches.push({
      type: "global_patch",
      operations: ["increase_energy", "increase_density"],
      parameters: { amount: 0.22 },
    });
  }

  return patches;
}

function matchRole(role: InstrumentRole, needle: string): boolean {
  const blob = `${role.name} ${role.type} ${role.role} ${role.trackId}`.toLowerCase();
  return blob.includes(needle);
}

function tweakRoles(intent: SongIntent, prompt: string, actions: MusicAction[]): InstrumentRole[] {
  const lower = prompt.toLowerCase();
  let roles = intent.instrumentRoles.map((role) => ({ ...role }));

  if (/\b(punchier|punchy|punch|harder)\b/.test(lower)) {
    roles = roles.map((role) =>
      role.role === "rhythm" || role.type === "drums"
        ? { ...role, densityMultiplier: Math.min(1.8, role.densityMultiplier + 0.4) }
        : role
    );
  }

  if (/\b(warmer|warm)\b/.test(lower) && /\bbass\b/.test(lower)) {
    roles = roles.map((role) =>
      role.role === "bass"
        ? {
            ...role,
            densityMultiplier: Math.min(1.4, role.densityMultiplier + 0.15),
            gmProgram: role.gmProgram === 33 ? 34 : role.gmProgram,
          }
        : role
    );
  }

  const wantsMelody = /\b(add a melody|add melody|add a lead|add lead)\b/.test(lower);
  if (wantsMelody && !roles.some((role) => role.role === "melody")) {
    roles.push({
      trackId: `track-${roles.length}`,
      name: "Melody",
      type: "melody",
      gmProgram: 81,
      role: "melody",
      octave: 4,
      densityMultiplier: 0.55,
    });
  } else if (wantsMelody) {
    roles = roles.map((role) =>
      role.role === "melody" ? { ...role, densityMultiplier: Math.min(1.3, role.densityMultiplier + 0.25) } : role
    );
  }

  for (const action of actions) {
    if (action.type !== "adjust_track") continue;
    const target = (readString(action.parameters.track) ?? readString(action.parameters.name) ?? "").toLowerCase();
    const amount = readNumber(action.parameters.amount) ?? 0.2;
    roles = roles.map((role) => {
      if (target && !matchRole(role, target)) {
        return role;
      }
      return {
        ...role,
        densityMultiplier: Math.min(1.8, Math.max(0.1, role.densityMultiplier + amount)),
      };
    });
  }

  return capInstrumentRoles(roles);
}

export function applyPlaygroundEdit(
  intent: SongIntent,
  prompt: string,
  actions: MusicAction[]
): { intent: SongIntent; summary: string } {
  let next: SongIntent = { ...intent, sections: intent.sections.map((section) => ({ ...section })) };
  const nl = interpretNaturalLanguage(prompt);
  const patches = [...(nl?.patches ?? []), ...playgroundPatches(prompt)];
  for (const patch of patches) {
    next = applyPatchToIntent(next, patch);
  }

  const tempoAction = actions.find((action) => action.type === "change_tempo");
  const nextTempo = readNumber(tempoAction?.parameters.bpm);
  if (typeof nextTempo === "number") {
    next = { ...next, tempo: nextTempo };
  }
  const keyAction = actions.find((action) => action.type === "change_key");
  const nextKey = readString(keyAction?.parameters.key);
  if (nextKey) {
    next = { ...next, key: nextKey };
  }

  next = {
    ...next,
    instrumentRoles: tweakRoles(next, prompt, actions),
  };

  const summary =
    nl?.summary ||
    (patches.length > 0 ? patches.map((patch) => patch.operations.join(", ")).join("; ") : "Regenerated from the current idea.");

  return { intent: next, summary };
}

export function inferPromptHints(prompt: string): {
  bpm?: number;
  key?: string;
  style?: string;
  mood?: string;
} {
  const bpmMatch = prompt.match(/(\d{2,3})\s*bpm/i);
  const keyMatch = prompt.match(/\b([A-G](?:#|b)?)\s*(major|minor)\b/i);
  const lower = prompt.toLowerCase();
  const styles = ["lofi", "lo-fi", "hiphop", "hip-hop", "cinematic", "bollywood", "edm", "jazz", "rock", "ambient", "world"];
  const style = styles.find((entry) => lower.includes(entry.replace("-", "")));
  return {
    bpm: bpmMatch ? Number(bpmMatch[1]) : undefined,
    key: keyMatch ? `${keyMatch[1].toUpperCase()} ${keyMatch[2].toLowerCase() === "minor" ? "Minor" : "Major"}` : undefined,
    style: style === "lo-fi" ? "lofi" : style === "hip-hop" ? "hiphop" : style,
    mood: /\b(chill|calm|relaxed)\b/.test(lower)
      ? "chill"
      : /\b(energetic|hype|upbeat)\b/.test(lower)
        ? "energetic"
        : undefined,
  };
}
