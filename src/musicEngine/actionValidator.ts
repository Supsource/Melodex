import type { MusicAction, MusicProject } from '../common/types';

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

export function validateActions(
    actions: MusicAction[],
    project: MusicProject | null,
    prompt: string
): ValidationResult {
    const rejectedTypes: string[] = [];
    const projectExists = project && project.tracks.length > 0;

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

        return true;
    }).map((action) => {
        // Guardrail 2: Strip progression edits from non-create actions on existing projects
        if (isEditing && action.type !== 'create_song' && action.type !== 'change_key' && action.type !== 'change_tempo') {
            const nextParams = { ...action.parameters };

            if ('progression' in nextParams) {
                console.info(`[ActionValidator] Stripped chord progression from ${action.type} to preserve structure.`);
                delete nextParams.progression;
            }

            if ('chordProgression' in nextParams) {
                console.info(`[ActionValidator] Stripped chord progression from ${action.type} to preserve structure.`);
                delete nextParams.chordProgression;
            }

            return {
                ...action,
                parameters: nextParams
            };
        }

        return action;
    });

    return {
        actions: filteredActions,
        rejectedTypes
    };
}
