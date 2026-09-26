import type { IllustrationKind } from "@/lib/illustrations";

export type ProductFeature = {
  slug: string;
  title: string;
  eyebrow: string;
  summary: string;
  /** Static social preview; the page itself uses the animated illustration. */
  image: string;
  illustration: IllustrationKind;
  imageAlt: string;
  whatItDoes: string;
  howItWorks: string[];
  usefulWhen: string[];
};

export const productFeatures: ProductFeature[] = [
  {
    slug: "desktop",
    title: "Desktop",
    eyebrow: "The working studio",
    summary: "A familiar place to arrange, edit, and finish the parts that make up a song.",
    image: "/marketing/features/studio-surface.png",
    illustration: "studio",
    imageAlt: "Arrangement, piano roll, mixer, and library unified in one music workspace",
    whatItDoes:
      "Melodex Studio keeps the arrangement, piano roll, mixer, and sound library around the same project. You can begin with an idea, then keep working directly on the tracks it creates.",
    howItWorks: [
      "Start a project from an idea or add material to a timeline yourself.",
      "Use tracks, clips, the piano roll, and mixer to inspect and refine the arrangement.",
      "Keep the same project open while you ask Copilot for a change or make one by hand.",
    ],
    usefulWhen: [
      "You want an AI-assisted starting point without leaving the normal production workflow.",
      "You need to see and alter the musical material rather than receive a finished audio file.",
    ],
  },
  {
    slug: "copilot",
    title: "Copilot",
    eyebrow: "An agent inside the session",
    summary: "Describe a change in musical terms and keep the resulting work editable.",
    image: "/marketing/features/copilot-surface.png",
    illustration: "copilot",
    imageAlt: "A music prompt applying targeted changes to tracks in an editable arrangement",
    whatItDoes:
      "Copilot helps turn plain-language direction into changes inside the current project. Its job is not to replace the session with an unrelated song; it works against the tracks and sections already there.",
    howItWorks: [
      "Give Copilot a musical direction, such as a less busy intro or a stronger chorus.",
      "It interprets the request in the context of the project and the material around it.",
      "Review the result on the timeline, then keep it, adjust it, or continue the conversation.",
    ],
    usefulWhen: [
      "You know the feel you want but do not want to translate it into a dozen small edits first.",
      "You want to explore an arrangement idea while preserving the parts that already work.",
    ],
  },
  {
    slug: "export",
    title: "Export",
    eyebrow: "Take the project with you",
    summary: "Leave with a mix, stems, or MIDI when the next step belongs somewhere else.",
    image: "/marketing/features/export-surface.png",
    illustration: "export",
    imageAlt: "An editable session becoming a stereo mix, separated stems, and MIDI",
    whatItDoes:
      "Melodex can render the project as a mix, separate stems, or MIDI. That makes it practical to sketch and revise in Melodex, then move the material into another DAW for recording, mixing, or finishing.",
    howItWorks: [
      "Choose whether you need a stereo mix, individual stems, MIDI, or a combination.",
      "Select the tracks that belong in the export.",
      "Open the exported material in the next stage of your workflow.",
    ],
    usefulWhen: [
      "You want to finish with familiar plug-ins or a collaborator’s studio setup.",
      "You need individual parts for a mix, edit, performance, or handoff.",
    ],
  },
  {
    slug: "web-workspace",
    title: "Web workspace",
    eyebrow: "Projects that travel",
    summary: "Open the same project in the browser when you need to pick up an idea away from the desktop.",
    image: "/marketing/product/web-workspace.png",
    illustration: "workspace",
    imageAlt: "The same editable session continuing across phone, browser, and desktop",
    whatItDoes:
      "The web workspace gives you a way to access your Melodex project from the browser. It is useful for picking up a sketch, checking a session, or moving an idea forward before returning to the desktop studio.",
    howItWorks: [
      "Open your workspace in the browser and select the project you want to continue.",
      "Use the project context already stored with that session.",
      "Return to the desktop when you want the full studio surface.",
    ],
    usefulWhen: [
      "An idea arrives away from your main production machine.",
      "You want continuity between a quick check-in and a deeper studio session.",
    ],
  },
  {
    slug: "tansen-copilot",
    title: "Tansen and Copilot",
    eyebrow: "Musical work, divided well",
    summary: "Different musical jobs can be handled as focused passes inside one structured project.",
    image: "/marketing/product/parallel-passes.png",
    illustration: "parallel",
    imageAlt: "Parallel rhythm, harmony, melody, and arrangement passes rejoining one session",
    whatItDoes:
      "Melodex treats a session as musical structure rather than an opaque audio result. That lets its model layer and Copilot work with the project’s tracks, sections, notes, and arrangement instead of guessing from a flattened file.",
    howItWorks: [
      "A request is interpreted in relation to the current project.",
      "The relevant musical material is considered as part of the arrangement.",
      "The resulting pass writes back into the same editable session.",
    ],
    usefulWhen: [
      "You want an edit to respect the parts and sections already in the song.",
      "You need to keep producing after the first idea, rather than regenerate from scratch.",
    ],
  },
  {
    slug: "studio-preferences",
    title: "Studio preferences",
    eyebrow: "A consistent starting point",
    summary: "Set the defaults that help a new project feel closer to your musical taste.",
    image: "/marketing/product/preferences.png",
    illustration: "preferences",
    imageAlt: "Personal music preferences shaping several different sessions consistently",
    whatItDoes:
      "Studio preferences let you set defaults such as key, tempo feel, kick level, genre, and arrangement density. They give a project a more consistent starting point before you begin refining it.",
    howItWorks: [
      "Set the musical and production defaults you reach for most often.",
      "Start a project with those defaults available as context.",
      "Keep adjusting the session by ear once material is on the timeline.",
    ],
    usefulWhen: [
      "You repeatedly begin in a familiar tempo range, energy level, or palette.",
      "You want fewer blank-slate decisions at the start of a session.",
    ],
  },
  {
    slug: "library-search",
    title: "Fast library search",
    eyebrow: "Find the right material",
    summary: "Search instruments and MIDI by the musical role they need to play.",
    image: "/marketing/product/library-search.png",
    illustration: "library",
    imageAlt: "A focused library search finding a matching keyboard phrase for the timeline",
    whatItDoes:
      "The library is organized around usable musical context such as part, length, and tempo. That makes it easier to find a sound or MIDI phrase that fits the song instead of browsing without an arrangement in mind.",
    howItWorks: [
      "Search for an instrument or MIDI clip using the role it needs to fill.",
      "Narrow options by attributes such as length and tempo.",
      "Drop the selected material into the project and continue arranging.",
    ],
    usefulWhen: [
      "A section needs a specific part, such as a warmer keyboard or a short transition.",
      "You want to move from an idea to usable material without breaking concentration.",
    ],
  },
  {
    slug: "plan",
    title: "Plan",
    eyebrow: "Give a bigger idea a shape",
    summary: "Clarify the direction before asking the project to do the musical work.",
    image: "/marketing/product/plan.png",
    illustration: "plan",
    imageAlt: "A rough musical idea becoming a structured section-by-section song plan",
    whatItDoes:
      "For larger ideas, planning turns a loose direction into an intentional arrangement path. It gives the session a clearer structure before the individual parts are written.",
    howItWorks: [
      "Start with the kind of track or cue you want to make.",
      "Answer the few questions needed to clarify its direction.",
      "Use the resulting plan as the basis for the arrangement work that follows.",
    ],
    usefulWhen: [
      "You have a strong mood or purpose in mind but not yet a full structure.",
      "You want to prevent a first draft from becoming a loop with no destination.",
    ],
  },
  {
    slug: "edit",
    title: "Edit",
    eyebrow: "Change the part that needs changing",
    summary: "Work on a clip, track, or section while keeping the rest of the song intact.",
    image: "/marketing/features/session-not-file.png",
    illustration: "edit",
    imageAlt: "A precise edit scoped to one section while the rest of the session stays fixed",
    whatItDoes:
      "Editing in Melodex happens against tracks, clips, and MIDI on the timeline. You can select material, rewrite it, resize it, move it, or make a focused request while the rest of the project remains available as context.",
    howItWorks: [
      "Select the clip or section you want to affect.",
      "Make the change in the piano roll, arrangement, or with a natural-language request.",
      "Listen in context, then refine or undo the result.",
    ],
    usefulWhen: [
      "The verse works but the chorus needs a different level of energy.",
      "You want to preserve a melody while adjusting harmony, groove, or instrumentation around it.",
    ],
  },
  {
    slug: "listen",
    title: "Listen",
    eyebrow: "Find the actual problem",
    summary: "Use the session to isolate what is competing, missing, or doing too much.",
    image: "/marketing/product/listen.png",
    illustration: "listen",
    imageAlt: "Mute and solo choices revealing and resolving a clash inside the mix",
    whatItDoes:
      "Listening is where production decisions become clear. Melodex keeps the individual parts available, so you can mute, solo, and swap material until you can hear what the song needs.",
    howItWorks: [
      "Listen to the full arrangement, then isolate the section that feels wrong.",
      "Mute or solo tracks to identify the source of the issue.",
      "Adjust the part, compare it in context, and keep moving.",
    ],
    usefulWhen: [
      "A chorus feels crowded and you need to find which part is causing it.",
      "You want to make a decision by ear before committing to a rewrite.",
    ],
  },
  {
    slug: "arrangement",
    title: "Arrangement",
    eyebrow: "See the song as parts",
    summary: "Build and balance drums, bass, keys, strings, and more from intro through outro.",
    image: "/marketing/features/studio-surface.png",
    illustration: "arrangement",
    imageAlt: "A complete arrangement with tracks, piano roll, mixer, and sound library",
    whatItDoes:
      "The arrangement view keeps the song’s sections and tracks visible at once. That is where you can decide when an instrument enters, what drops away, and how the energy moves through the track.",
    howItWorks: [
      "Lay parts out across the timeline and organize them into sections.",
      "Mute, solo, and balance tracks as the arrangement develops.",
      "Use the piano roll and mixer when a broad arrangement decision needs a precise adjustment.",
    ],
    usefulWhen: [
      "You need the chorus to open up without rewriting the entire song.",
      "You want to turn a promising loop into a track with contrast and movement.",
    ],
  },
  {
    slug: "add-context",
    title: "Add context",
    eyebrow: "Point to what you mean",
    summary: "Give Copilot a clip, MIDI loop, or reference so a request starts from the right material.",
    image: "/marketing/features/copilot-surface.png",
    illustration: "context",
    imageAlt: "A prompt targeting selected clips and tracks while preserving project context",
    whatItDoes:
      "Context helps a request stay specific. Instead of asking for a general change, you can point Copilot at the material that should inform its next move.",
    howItWorks: [
      "Select the relevant clip, MIDI loop, or reference in the session.",
      "Describe what you want to change or continue from that material.",
      "Review the new material against the surrounding tracks.",
    ],
    usefulWhen: [
      "You want a new part to answer an existing motif instead of arriving from nowhere.",
      "A request needs to apply to one clip or section, not the entire project.",
    ],
  },
  {
    slug: "checkpoints",
    title: "Checkpoints",
    eyebrow: "Try without losing the good version",
    summary: "Keep track of how a session evolved and return to an earlier draft when needed.",
    image: "/marketing/features/iterate-in-words.png",
    illustration: "checkpoints",
    imageAlt: "Three revisions of one session preserving its core musical idea",
    whatItDoes:
      "Checkpoints make revision less risky. When you try a new direction, you can compare it with where the project was before and roll back if the earlier version had the better feel.",
    howItWorks: [
      "Make a change or explore an alternate direction.",
      "Review the evolving session as a series of drafts.",
      "Return to a previous version when that is the version worth keeping.",
    ],
    usefulWhen: [
      "You want to test a bolder arrangement idea without committing blindly.",
      "A change fixed one section but took away something you liked elsewhere.",
    ],
  },
  {
    slug: "instruments",
    title: "Instruments",
    eyebrow: "Change the palette, keep the part",
    summary: "Swap a kit, keyboard, or other sound without rebuilding the song.",
    image: "/marketing/product/instruments.png",
    illustration: "instruments",
    imageAlt: "One MIDI phrase keeping its notes while changing instrument palettes",
    whatItDoes:
      "Because the musical material remains editable, you can change the sound assigned to a part without needing to rewrite its notes. That makes instrumentation another production decision you can revisit later.",
    howItWorks: [
      "Choose the part whose sound needs to change.",
      "Browse the available instrument palette.",
      "Swap the sound and listen to the same notes in the full arrangement.",
    ],
    usefulWhen: [
      "The chords are right but the piano is not the right color for the track.",
      "You want to audition a different kit or texture without losing the existing performance.",
    ],
  },
  {
    slug: "midi-clips",
    title: "MIDI clips",
    eyebrow: "Useful phrases, still editable",
    summary: "Bring a phrase into the timeline and keep developing it as part of the song.",
    image: "/marketing/product/midi-clips.png",
    illustration: "midi",
    imageAlt: "A reusable MIDI phrase moving from the library into a song arrangement",
    whatItDoes:
      "MIDI clips are musical material you can place on the timeline and continue shaping. They are useful when you need a starting phrase, rhythmic idea, or part that can still be edited in the piano roll.",
    howItWorks: [
      "Find a clip that fits the role, length, and tempo you need.",
      "Place it on the arrangement where the part belongs.",
      "Edit its notes, timing, or placement as the song takes shape.",
    ],
    usefulWhen: [
      "You need a quick musical starting point without committing to a fixed audio loop.",
      "A section needs a related variation of an idea already in the project.",
    ],
  },
  {
    slug: "templates",
    title: "Templates",
    eyebrow: "Start with a useful shape",
    summary: "Begin from a session structure, then fill it with the music that belongs to your idea.",
    image: "/marketing/product/templates.png",
    illustration: "templates",
    imageAlt: "A selected song template expanding into a structured multitrack session",
    whatItDoes:
      "Templates give a project an initial shape before the notes are written. They are a practical way to avoid an empty timeline while keeping the structure flexible enough to change.",
    howItWorks: [
      "Choose a session shape that is close to the kind of track you want to make.",
      "Use its sections and track roles as a starting point.",
      "Fill, replace, shorten, or extend those parts as the idea develops.",
    ],
    usefulWhen: [
      "You know the general form you need but do not want to build the scaffolding from scratch.",
      "You want a first draft to begin with contrast, sections, and a destination.",
    ],
  },
];

export function getProductFeature(slug: string): ProductFeature | null {
  return productFeatures.find((feature) => feature.slug === slug) ?? null;
}
