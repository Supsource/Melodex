import type { JsonValue, MusicAction, MusicProject } from '../common/types';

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

    if (promptSection && actionType !== 'add_section' && actionType !== 'duplicate_section' && actionType !== 'extend_section' && actionType !== 'delete_section') {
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
        // No guardrails needed for an empty canvas
        return { actions, rejectedTypes };
    }

    const isEditing = isEditingPrompt(prompt);
    const isExplicitNew = isExplicitNewSongPrompt(prompt);

    const filteredActions = actions.filter((action) => {
        // Guardrail 1: Block create_song conditionally
        if (action.type === 'create_song') {
            if (!isExplicitNew) {
                console.warn(`[ActionValidator] Blocked create_song. Project exists and prompt is not an explicit new song request: "${prompt}"`);
                rejectedTypes.push(action.type);
                return false;
            }
        }

        if (action.type === 'change_tempo' && !promptExplicitlyChangesTempo(prompt)) {
            console.warn(`[ActionValidator] Blocked change_tempo without an explicit tempo request: "${prompt}"`);
            rejectedTypes.push(action.type);
            return false;
        }

        if (action.type === 'change_key' && !promptExplicitlyChangesKey(prompt)) {
            console.warn(`[ActionValidator] Blocked change_key without an explicit key request: "${prompt}"`);
            rejectedTypes.push(action.type);
            return false;
        }

        return true;
    }).map((action) => {
        // Guardrail 2: Strip progression edits from non-create actions on existing projects
        if (action.type !== 'create_song' && action.type !== 'change_key' && action.type !== 'change_tempo') {
            const nextParams = sanitizeEditParameters(action.parameters as Record<string, unknown>, promptSection, action.type);

            return {
                ...action,
                parameters: nextParams
            };
        }

        return action;
    });

    if (isEditing && hasDropIntent(prompt) && !filteredActions.some((action) => (
        action.type === 'modify_section' &&
        (
            (action.parameters as Record<string, unknown>).drop === true ||
            (((action.parameters as Record<string, unknown>).changes as Record<string, unknown> | undefined)?.drop === true)
        )
    ))) {
        filteredActions.push({
            type: 'modify_section',
            parameters: {
                section: promptSection ?? 'chorus',
                drop: true
            }
        });
    }

    return {
        actions: filteredActions,
        rejectedTypes
    };
}
