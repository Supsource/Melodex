import type { SongIntent, SectionIntent, AiPatch, PatchResult, PatchOperation } from '../types';
import { deterministicUnit } from '../prng';

function applySectionOperation(
  section: SectionIntent,
  operation: PatchOperation,
  parameters: Record<string, number | string | boolean>,
): SectionIntent {
  const updated = { ...section };

  switch (operation) {
    case 'increase_energy': {
      const amount = (parameters.amount as number) ?? 0.15;
      updated.energy = Math.min(1, section.energy + amount);
      updated.density = Math.min(1, section.density + amount * 0.7);
      updated.intensity = Math.min(1, section.intensity + amount * 0.5);
      break;
    }
    case 'decrease_energy': {
      const amount = (parameters.amount as number) ?? 0.15;
      updated.energy = Math.max(0, section.energy - amount);
      updated.density = Math.max(0, section.density - amount * 0.7);
      updated.intensity = Math.max(0, section.intensity - amount * 0.5);
      break;
    }
    case 'increase_density': {
      const amount = (parameters.amount as number) ?? 0.15;
      updated.density = Math.min(1, section.density + amount);
      break;
    }
    case 'decrease_density': {
      const amount = (parameters.amount as number) ?? 0.15;
      updated.density = Math.max(0, section.density - amount);
      break;
    }
    case 'add_tension': {
      const amount = (parameters.amount as number) ?? 0.2;
      updated.harmonicTension = Math.min(1, section.harmonicTension + amount);
      if (section.dominantRole === 'release') {
        updated.dominantRole = 'build_up';
      }
      break;
    }
    case 'remove_tension': {
      const amount = (parameters.amount as number) ?? 0.2;
      updated.harmonicTension = Math.max(0, section.harmonicTension - amount);
      if (section.dominantRole === 'build_up') {
        updated.dominantRole = 'release';
      }
      break;
    }
    case 'simplify': {
      updated.density = Math.max(0.1, section.density * 0.6);
      updated.intensity = Math.max(0.1, section.intensity * 0.7);
      break;
    }
    case 'complexify': {
      updated.density = Math.min(1, section.density * 1.4);
      updated.intensity = Math.min(1, section.intensity * 1.3);
      break;
    }
    case 'make_brighter': {
      updated.energy = Math.min(1, section.energy + 0.1);
      updated.harmonicTension = Math.min(1, section.harmonicTension + 0.15);
      break;
    }
    case 'make_darker': {
      updated.energy = Math.max(0, section.energy - 0.1);
      updated.harmonicTension = Math.max(0, section.harmonicTension - 0.1);
      break;
    }
    case 'more_rhythmic': {
      updated.density = Math.min(1, section.density + 0.15);
      updated.intensity = Math.min(1, section.intensity + 0.1);
      break;
    }
    case 'less_rhythmic': {
      updated.density = Math.max(0, section.density - 0.15);
      updated.intensity = Math.max(0, section.intensity - 0.1);
      break;
    }
    default:
      break;
  }

  return updated;
}

export function applyPatchToIntent(intent: SongIntent, patch: AiPatch): SongIntent {
  const updated = { ...intent };

  switch (patch.type) {
    case 'section_patch': {
      updated.sections = intent.sections.map(s => {
        if (s.id === patch.sectionId) {
          let modified = s;
          for (const op of patch.operations) {
            modified = applySectionOperation(modified, op, patch.parameters);
          }
          return modified;
        }
        return s;
      });
      updated.energyCurve = buildUpdatedEnergyCurve(updated.sections, intent.totalBars);
      break;
    }
    case 'track_patch': {
      const targetSection = patch.sectionId;
      updated.sections = intent.sections.map(s => {
        if (!targetSection || s.id === targetSection) {
          let modified = s;
          for (const op of patch.operations) {
            modified = applySectionOperation(modified, op, patch.parameters);
          }
          return modified;
        }
        return s;
      });
      updated.instrumentRoles = intent.instrumentRoles.map(r => {
        if (r.trackId === patch.trackId) {
          const energyMod = patch.operations.includes('increase_energy') ? 0.15
            : patch.operations.includes('decrease_energy') ? -0.15 : 0;
          return {
            ...r,
            densityMultiplier: Math.min(1, Math.max(0.1, r.densityMultiplier + energyMod)),
          };
        }
        return r;
      });
      updated.energyCurve = buildUpdatedEnergyCurve(updated.sections, intent.totalBars);
      break;
    }
    case 'global_patch': {
      for (const op of patch.operations) {
        updated.sections = updated.sections.map(s => applySectionOperation(s, op, patch.parameters));
      }
      updated.energyCurve = buildUpdatedEnergyCurve(updated.sections, intent.totalBars);
      break;
    }
  }

  return updated;
}

function buildUpdatedEnergyCurve(sections: SectionIntent[], totalBars: number) {
  const curve = [];
  for (const section of sections) {
    for (let i = 0; i < section.length; i++) {
      const bar = section.startBar + i;
      curve.push({
        bar,
        energy: section.energy,
        density: section.density,
        tension: section.harmonicTension,
      });
    }
  }
  return curve;
}

export interface PatchInterpretation {
  patches: AiPatch[];
  summary: string;
}

export function interpretNaturalLanguage(prompt: string): PatchInterpretation | null {
  const lower = prompt.toLowerCase();

  const sectionKeywords: Record<string, string> = {
    intro: 'intro', verse: 'verse', chorus: 'chorus',
    bridge: 'bridge', outro: 'outro', build: 'build',
    break: 'break', drop: 'drop',
  };

  let targetSection: string | undefined;
  for (const [keyword, sectionId] of Object.entries(sectionKeywords)) {
    if (lower.includes(keyword)) {
      targetSection = sectionId;
      break;
    }
  }

  const patches: AiPatch[] = [];

  if (/\b(energetic|louder|bigger|powerful|intense|pump)\b/.test(lower)) {
    const params: Record<string, number | string | boolean> = { amount: lower.includes('much') ? 0.3 : 0.15 };
    if (targetSection) {
      patches.push({ type: 'section_patch', sectionId: targetSection, operations: ['increase_energy', 'increase_density'], parameters: params });
    } else {
      patches.push({ type: 'global_patch', operations: ['increase_energy', 'increase_density'], parameters: params });
    }
  }

  if (/\b(darker|dark|gloomy|sad|minor)\b/.test(lower)) {
    const params = { amount: 0.15 };
    if (targetSection) {
      patches.push({ type: 'section_patch', sectionId: targetSection, operations: ['make_darker', 'remove_tension'], parameters: params });
    } else {
      patches.push({ type: 'global_patch', operations: ['make_darker', 'remove_tension'], parameters: params });
    }
  }

  if (/\b(brighter|bright|happy|major|light)\b/.test(lower)) {
    const params = { amount: 0.15 };
    if (targetSection) {
      patches.push({ type: 'section_patch', sectionId: targetSection, operations: ['make_brighter'], parameters: params });
    } else {
      patches.push({ type: 'global_patch', operations: ['make_brighter'], parameters: params });
    }
  }

  if (/\b(tension|suspense|build|anticipat)\b/.test(lower)) {
    const params = { amount: 0.25 };
    if (targetSection) {
      patches.push({ type: 'section_patch', sectionId: targetSection, operations: ['add_tension'], parameters: params });
    } else {
      patches.push({ type: 'global_patch', operations: ['add_tension'], parameters: params });
    }
  }

  if (/\b(release|relax|calm|peaceful|chill)\b/.test(lower)) {
    const params = { amount: 0.2 };
    if (targetSection) {
      patches.push({ type: 'section_patch', sectionId: targetSection, operations: ['remove_tension', 'decrease_energy'], parameters: params });
    } else {
      patches.push({ type: 'global_patch', operations: ['remove_tension', 'decrease_energy'], parameters: params });
    }
  }

  if (/\b(simplify|minimal|sparse|less)\b/.test(lower)) {
    if (targetSection) {
      patches.push({ type: 'section_patch', sectionId: targetSection, operations: ['simplify'], parameters: {} });
    } else {
      patches.push({ type: 'global_patch', operations: ['simplify'], parameters: {} });
    }
  }

  if (/\b(complex|dense|more|lush|rich|thick)\b/.test(lower)) {
    if (targetSection) {
      patches.push({ type: 'section_patch', sectionId: targetSection, operations: ['complexify'], parameters: {} });
    } else {
      patches.push({ type: 'global_patch', operations: ['complexify'], parameters: {} });
    }
  }

  if (/\b(rhythmic|groove|bounce|swing)\b/.test(lower)) {
    if (targetSection) {
      patches.push({ type: 'section_patch', sectionId: targetSection, operations: ['more_rhythmic'], parameters: {} });
    } else {
      patches.push({ type: 'global_patch', operations: ['more_rhythmic'], parameters: {} });
    }
  }

  if (patches.length === 0) return null;

  const summary = patches.map(p => `${p.operations.join(', ')} ${p.type === 'global_patch' ? '(global)' : `on ${p.type === 'section_patch' ? p.sectionId : p.trackId}`}`).join('; ');

  return { patches, summary };
}
