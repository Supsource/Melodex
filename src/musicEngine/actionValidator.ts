import type { JsonValue, MusicAction, MusicProject } from '../common/types';
import { finalizeActionScope, isAmbiguousEditPrompt, stampPlanScope } from '../services/editPlan';

export const EDITING_KEYWORDS = [
    'increase',
    'decrease',
    'make',
    'adjust',
    'add',
    'remove',
    'change',
    'modify',
    'reduce',
    'more',
    'less',
    'punchier',
    'softer',
    'louder',
    'quieter'
];

export const NEW_SONG_EXPLICIT_PHRASES = [
    'create a new song',
    'start a new track',
    'generate a new song',
    'reset project',
    'new project',
    'new beat',
    'make a new track',
    'make a new beat',
    'new arrangement'
];

export function isExplicitNewSongPrompt(prompt: string): boolean {
    const lowered = prompt.toLowerCase();
    return NEW_SONG_EXPLICIT_PHRASES.some((phrase) => lowered.includes(phrase));
}

export function isEditingPrompt(prompt: string): boolean {
    const lowered = prompt.toLowerCase();
    return EDITING_KEYWORDS.some((keyword) => lowered.includes(keyword));
}

export interface ValidationResult {
    actions: MusicAction[];
    rejectedTypes: string[];
}

function detectPromptSection(prompt: string): string | undefined {
    const lowered = prompt.toLowerCase();

    if (lowered.includes('intro')) return 'intro';
    if (lowered.includes('verse')) return 'verse';
    if (lowered.includes('chorus') || lowered.includes('hook') || lowered.includes('drop')) return 'chorus';
    if (lowered.includes('bridge')) return 'bridge';
    if (lowered.includes('outro')) return 'outro';
    return undefined;
}

function hasDropIntent(prompt: string): boolean {
    const lowered = prompt.toLowerCase();
    return lowered.includes('beat drop') || lowered.includes('build and drop') || lowered.includes(' drop');
}

function promptExplicitlyChangesTempo(prompt: string): boolean {
    const lowered = prompt.toLowerCase();
    return (lowered.includes('tempo') || lowered.includes('bpm')) && /\d{2,3}\s*bpm/i.test(prompt);
}

function promptExplicitlyChangesKey(prompt: string): boolean {
    const lowered = prompt.toLowerCase();
    return lowered.includes('change key') || /\b([a-g](?:#|b)?)\s*(major|minor)\b/i.test(lowered);
}

function sanitizeEditParameters(
    parameters: Record<string, unknown>,
    promptSection: string | undefined,
    actionType: MusicAction['type']
): Record<string, JsonValue> {
    const nextParams = { ...parameters };

    delete nextParams.progression;
    delete nextParams.chordProgression;
    delete nextParams.arrangement;
    delete nextParams.lengthBars;
    delete nextParams.bpm;
    delete nextParams.key;
    delete nextParams.overwriteClip;
    delete nextParams.regenerateAll;

    if (!nextParams.section && !nextParams.sections && !nextParams.sectionId
        && promptSection && actionType !== 'add_section' && actionType !== 'duplicate_section' && actionType !== 'extend_section' && actionType !== 'delete_section') {
        nextParams.section = promptSection;
    }

    return nextParams as Record<string, JsonValue>;
}

export function validateActions(
    actions: MusicAction[],
    project: MusicProject | null,
    prompt: string
): ValidationResult {
    const rejectedTypes: string[] = [];
    const projectExists = project && project.tracks.length > 0;
    const promptSection = detectPromptSection(prompt);

    if (!projectExists) {
        return { actions, rejectedTypes };
    }

    if (isAmbiguousEditPrompt(prompt)) {
        return { actions: [], rejectedTypes };
    }

    const isEditing = isEditingPrompt(prompt);
    const isExplicitNew = isExplicitNewSongPrompt(prompt);
    const originalActionCount = actions.length;

    const transformedActions: MusicAction[] = [];

    for (const action of actions) {
        if (action.type === 'generate_instrument') {
            transformedActions.push(action);
            continue;
        }
        if (action.type === 'create_song') {
            if (!isExplicitNew) {
                console.log(`[ActionValidator] Transforming create_song into extend_project actions for prompt: "${prompt}"`);
                const expandedActions = transformCreateSongToExtendActions(action, project!);
                transformedActions.push(...expandedActions);
            } else {
                transformedActions.push(action);
            }
            continue;
        }

        if (action.type === 'change_tempo' && !promptExplicitlyChangesTempo(prompt)) {
            console.warn(`[ActionValidator] Blocked change_tempo without an explicit tempo request: "${prompt}"`);
            rejectedTypes.push(action.type);
            continue;
        }

        if (action.type === 'change_key' && !promptExplicitlyChangesKey(prompt)) {
            console.warn(`[ActionValidator] Blocked change_key without an explicit key request: "${prompt}"`);
            rejectedTypes.push(action.type);
            continue;
        }

        const nextParams = sanitizeEditParameters(action.parameters as Record<string, unknown>, promptSection, action.type);
        transformedActions.push(finalizeActionScope({
            ...action,
            parameters: nextParams
        }, project, prompt));
    }

    if (originalActionCount > 0 && isEditing && hasDropIntent(prompt) && !transformedActions.some((action) => (
        action.type === 'modify_section' &&
        (
            (action.parameters as Record<string, unknown>).drop === true ||
            (((action.parameters as Record<string, unknown>).changes as Record<string, unknown> | undefined)?.drop === true)
        )
    ))) {
        transformedActions.push({
            type: 'modify_section',
            parameters: {
                section: promptSection ?? 'chorus',
                drop: true
            }
        });
    }

    return {
        actions: stampPlanScope(transformedActions, project, prompt),
        rejectedTypes
    };
}

function transformCreateSongToExtendActions(action: MusicAction, project: MusicProject): MusicAction[] {
    const params = action.parameters as Record<string, unknown>;
    const newActions: MusicAction[] = [];
    const existingTrackTypes = new Set(project.tracks.map(t => t.type));

    const tracks = params.tracks as Array<{ trackType?: string; instrument?: string }> | undefined;
    const instruments = params.instruments as Array<{ trackType?: string; instrument?: string }> | undefined;

    const trackList = [...(tracks ?? []), ...(instruments ?? [])];

    for (const track of trackList) {
        const trackType = track.trackType as string | undefined;
        if (trackType && !existingTrackTypes.has(trackType as Parameters<typeof existingTrackTypes.has>[0])) {
            newActions.push({
                type: 'add_instrument',
                parameters: { trackType }
            });
        }
    }

    const arrangement = params.arrangement as Array<{ section?: string; startBar?: number; length?: number }> | undefined;
    if (arrangement && arrangement.length > 0) {
        for (const section of arrangement) {
            if (section.section) {
                newActions.push({
                    type: 'add_section',
                    parameters: {
                        sectionType: section.section,
                        length: section.length ?? 8
                    }
                });
            }
        }
    }

    if (newActions.length === 0) {
        newActions.push({
            type: 'add_section',
            parameters: {
                sectionType: 'verse',
                length: 8
            }
        });
    }

    return newActions;
}
