/** Semantic artwork keys, independent of image filenames and social-preview assets. */
export const illustrationCopy = {
  prompt: ["FROM A FEELING TO A FIRST DRAFT", "Describe it. Shape it.", "A musical prompt becomes separate, editable drums, bass, keys, and melody tracks."],
  studio: ["ONE PLACE TO MAKE IT YOURS", "Your whole studio, connected.", "An arrangement connects to a piano roll and mixer, with independent colored musical parts."],
  copilot: ["A LITTLE DIRECTION. A NEW POSSIBILITY.", "An idea becomes an edit.", "A request to lift the chorus connects to a highlighted group of notes inside an existing session."],
  export: ["KEEP THE MUSIC MOVING", "One session. Every next step.", "Separate tracks flow out of a session into a WAV mix, individual stems, and editable MIDI."],
  workspace: ["PICK UP WHERE YOU LEFT OFF", "The idea comes with you.", "Matching musical phrases connect a desktop session to a browser workspace."],
  parallel: ["DIFFERENT PARTS. ONE MUSICAL IDEA.", "Make room for every part.", "Rhythm, harmony, and melody follow independent paths and come together in one arrangement."],
  preferences: ["A STARTING POINT THAT SOUNDS LIKE YOU", "Set your own starting point.", "Tempo, key, and density settings shape the musical parts of a new session."],
  library: ["LESS SEARCHING. MORE MAKING.", "Find the missing piece.", "A search for warm keys selects a matching Rhodes phrase from a library of sounds."],
  plan: ["GIVE THE IDEA SOMEWHERE TO GO", "A little structure. More possibility.", "A musical idea unfolds into an intro, verse, chorus, and outro with a rising and falling energy curve."],
  edit: ["CHANGE A PART. KEEP THE FEELING.", "A small edit. A new direction.", "One chorus clip is selected and its MIDI notes change while the surrounding tracks remain intact."],
  listen: ["HEAR WHAT THE SONG NEEDS", "Find space in the mix.", "A bass track is isolated among three waveforms so its part can be heard in context."],
  arrangement: ["TURN A LOOP INTO A JOURNEY", "Build the shape of the song.", "Drums, bass, keys, and melody enter at different points across an intro, verse, and chorus."],
  context: ["POINT TO WHAT YOU MEAN", "Keep the next idea connected.", "A selected MIDI motif is attached to a Copilot request and informs the notes of a related phrase."],
  checkpoints: ["EVERY DIRECTION IS WORTH EXPLORING", "Try it. Keep a way back.", "Three connected versions of a musical phrase preserve the original while exploring two variations."],
  instruments: ["SAME NOTES. A DIFFERENT COLOUR.", "Find the voice of the part.", "The same MIDI phrase connects to piano, Rhodes, and synthesizer sound palettes."],
  midi: ["A STARTING POINT YOU CAN STILL SHAPE", "A phrase finds its place.", "A reusable MIDI clip moves from a library card into an open slot on a multitrack timeline."],
  templates: ["SKIP THE EMPTY TIMELINE", "Start with a shape. Make it yours.", "A song template supplies section outlines that fill with drums, bass, and keys."],
} as const;

export type IllustrationKind = keyof typeof illustrationCopy;

export function storyIllustration(title: string): IllustrationKind {
  if (/tansen|model/i.test(title)) return "parallel";
  if (/editable|edit/i.test(title)) return "edit";
  if (/daw|studio/i.test(title)) return "studio";
  return "prompt";
}
