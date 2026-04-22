import { normalizeArrangement } from './project';
import type { MusicProject, Section } from './types';

export interface SectionLayout {
  section: Section;
  absoluteStart: number;
  absoluteEnd: number;
}

export function buildSectionLayouts(
  project: Pick<MusicProject, 'arrangement' | 'metadata' | 'durationBars'>
): SectionLayout[] {
  const sections = normalizeArrangement(project);
  
  return sections.map((section) => ({
    section,
    absoluteStart: section.startBar,
    absoluteEnd: section.startBar + section.length
  }));
}

export function findSectionAtBar(
  layouts: SectionLayout[],
  bar: number
): SectionLayout | undefined {
  return layouts.find(
    (layout) => bar >= layout.absoluteStart && bar < layout.absoluteEnd
  );
}

export function getProjectDurationBars(
  project: Pick<MusicProject, 'arrangement' | 'metadata' | 'durationBars'>
): number {
  const layouts = buildSectionLayouts(project);
  
  if (layouts.length === 0) {
    return Math.max(8, project.durationBars ?? 32);
  }
  
  const maxEnd = Math.max(...layouts.map((l) => l.absoluteEnd));
  return maxEnd;
}

export function findSectionByType(
  project: Pick<MusicProject, 'arrangement' | 'metadata' | 'durationBars'>,
  type: Section['type']
): SectionLayout | undefined {
  const layouts = buildSectionLayouts(project);
  return layouts.find((layout) => layout.section.type === type);
}

export function getSectionAtBar(
  project: Pick<MusicProject, 'arrangement' | 'metadata' | 'durationBars'>,
  bar: number
): Section | undefined {
  const layouts = buildSectionLayouts(project);
  const found = findSectionAtBar(layouts, bar);
  return found?.section;
}

export function getSectionBarRange(
  project: Pick<MusicProject, 'arrangement' | 'metadata' | 'durationBars'>,
  type: Section['type']
): { startBar: number; endBar: number } | null {
  const found = findSectionByType(project, type);
  if (!found) return null;
  
  return {
    startBar: found.absoluteStart,
    endBar: found.absoluteEnd
  };
}