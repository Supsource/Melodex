<p align="center">
  <img src="../../../assets/images/icon.png" alt="Melodex Studio" width="220" />
</p>

# Melodex AI — Project Editor

Natural-language **partial edits** over an existing `CorpusDocument`.

Melodex is an AI-native DAW. The editor collaborates on the live project —
it does **not** regenerate the whole song, render audio, or write lyrics.

## Goal

```
Existing CorpusDocument + "Make the drums punchier."
        ↓
Modified CorpusDocument (only drums touched)
        ↓
Undo / redo via Melodex history
```

## Examples

| Instruction | Effect |
|-------------|--------|
| Make the drums punchier. | Raise drum-track velocities |
| Replace piano with synth. | Swap harmony/piano instrument id |
| Add a counter melody. | Add `role.counter_melody` track + clip |
| Simplify the bass. | Thin bass notes on bass clips only |
| Double the energy. | Scale velocities (+ mild tempo nudge) |

## API

```ts
import { createProjectEditor, applyNaturalLanguageEdit } from '../project-editor';

// One-shot
const result = applyNaturalLanguageEdit(document, 'Simplify the bass.');
// result.document — edited corpus
// result.before / result.inverseOps — for history

// Iterative session
const editor = createProjectEditor({ document });
editor.edit('Make the drums punchier.');
editor.edit('Add a counter melody.');
editor.undo(); // reversible
```

### Studio history

After `corpusDocumentToMusicProject`, wrap with Melodex `snapshotCommand`:

```ts
import { snapshotCommand } from '../../services/projectHistory';
import { studioHistoryPayload } from '../project-editor';

const payload = studioHistoryPayload(result);
const cmd = snapshotCommand(
  payload.label,
  musicProjectBefore,
  musicProjectAfter,
);
projectHistory.execute(cmd, musicProjectBefore);
```

## Design rules

- **Preserve** unaffected tracks, clips, and notes
- **Partial** edits via scoped ops (`trackIds` / `clipIds` / roles)
- **Iterative** sessions via `CorpusEditHistory` / `ProjectEditor`
- **Reversible** — every op has an inverse; snapshots for Studio undo
- **No audio** / WAV / MP3
- **No destructive regeneration** of the whole project

## Layout

```
project-editor/
  schema/     version pin
  types/      EditOp, EditPlan, EditResult
  api/        interfaces
  runtime/    plan, apply, invert, history, createProjectEditor
```

Schema `1.0.0`. Planner is deterministic heuristics (LLM planner can plug in later without changing apply/history).
