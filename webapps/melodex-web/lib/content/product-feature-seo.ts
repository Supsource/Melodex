export type ProductFeatureSeo = {
  title: string;
  description: string;
  relatedFeatures: string[];
  relatedArticles: string[];
};

export const productFeatureSeo: Record<string, ProductFeatureSeo> = {
  desktop: {
    title: "AI-Native Desktop DAW",
    description:
      "Work with arrangement, MIDI, piano roll, mixer, instruments, and an AI music copilot in one editable desktop project for Mac and Windows.",
    relatedFeatures: ["copilot", "arrangement", "export"],
    relatedArticles: ["traditional-daws-vs-melodex-studio"],
  },
  copilot: {
    title: "Natural Language Music Editing with Copilot",
    description:
      "Describe a musical change in plain language and let Melodex Copilot apply it to the relevant tracks or sections without flattening the project.",
    relatedFeatures: ["edit", "add-context", "checkpoints"],
    relatedArticles: ["tansen", "why-editable-music-matters-more-than-better-ai-generation"],
  },
  export: {
    title: "Export Music as WAV, Stems, and MIDI",
    description:
      "Export an editable Melodex project as a stereo mix, individual stems, or MIDI for production in Ableton Live, Logic Pro, FL Studio, and other DAWs.",
    relatedFeatures: ["desktop", "arrangement", "midi-clips"],
    relatedArticles: ["traditional-daws-vs-melodex-studio"],
  },
  "web-workspace": {
    title: "Web Workspace for Editable Music Projects",
    description:
      "Open a Melodex project in the browser to review or continue an idea, then return to the desktop studio for deeper arrangement and editing.",
    relatedFeatures: ["desktop", "checkpoints", "copilot"],
    relatedArticles: [],
  },
  "tansen-copilot": {
    title: "Tansen: AI for Structured Music Projects",
    description:
      "See how Tansen and Copilot work with tracks, sections, notes, harmony, rhythm, and arrangement instead of treating a song as one opaque audio file.",
    relatedFeatures: ["copilot", "edit", "add-context"],
    relatedArticles: ["tansen", "why-editable-music-matters-more-than-better-ai-generation"],
  },
  "studio-preferences": {
    title: "Music Production Preferences",
    description:
      "Set useful defaults for key, tempo feel, genre, arrangement density, and production choices so new Melodex projects start closer to your taste.",
    relatedFeatures: ["templates", "plan", "instruments"],
    relatedArticles: [],
  },
  "library-search": {
    title: "Search Instruments and MIDI by Musical Role",
    description:
      "Find instruments and editable MIDI phrases by role, length, tempo, and project context instead of browsing a music library without direction.",
    relatedFeatures: ["midi-clips", "instruments", "templates"],
    relatedArticles: [],
  },
  plan: {
    title: "Plan Song Arrangements with AI",
    description:
      "Turn a loose music idea into a section-by-section arrangement plan before Melodex writes the tracks, clips, and editable MIDI parts.",
    relatedFeatures: ["arrangement", "templates", "copilot"],
    relatedArticles: ["traditional-daws-vs-melodex-studio"],
  },
  edit: {
    title: "Edit AI-Generated Music Without Starting Over",
    description:
      "Change a clip, track, MIDI phrase, or song section while keeping the parts that already work in the same structured Melodex project.",
    relatedFeatures: ["copilot", "checkpoints", "arrangement"],
    relatedArticles: ["why-editable-music-matters-more-than-better-ai-generation"],
  },
  listen: {
    title: "Inspect and Refine a Multitrack Mix",
    description:
      "Mute, solo, compare, and revise individual parts in an editable session so you can identify what is competing, missing, or doing too much.",
    relatedFeatures: ["arrangement", "edit", "instruments"],
    relatedArticles: ["why-editable-music-matters-more-than-better-ai-generation"],
  },
  arrangement: {
    title: "AI-Assisted Music Arrangement",
    description:
      "Arrange drums, bass, harmony, melody, and instruments from intro to outro, then refine the MIDI and section-level energy in the same project.",
    relatedFeatures: ["plan", "edit", "midi-clips"],
    relatedArticles: [
      "traditional-daws-vs-melodex-studio",
      "why-editable-music-matters-more-than-better-ai-generation",
    ],
  },
  "add-context": {
    title: "Give an AI Music Copilot Project Context",
    description:
      "Point Melodex Copilot at a clip, MIDI loop, track, or reference so its next musical change starts from the material you actually mean.",
    relatedFeatures: ["copilot", "midi-clips", "tansen-copilot"],
    relatedArticles: ["tansen"],
  },
  checkpoints: {
    title: "Version History for Music Projects",
    description:
      "Try a new musical direction, compare revisions, and return to an earlier project checkpoint without losing the version that already worked.",
    relatedFeatures: ["edit", "copilot", "plan"],
    relatedArticles: ["why-editable-music-matters-more-than-better-ai-generation"],
  },
  instruments: {
    title: "Swap Instruments Without Rewriting MIDI",
    description:
      "Change the instrument assigned to a part while keeping its editable notes, timing, and place in the arrangement intact.",
    relatedFeatures: ["midi-clips", "library-search", "listen"],
    relatedArticles: [],
  },
  "midi-clips": {
    title: "Editable MIDI Clips for Music Production",
    description:
      "Add a MIDI phrase to the timeline, then change its notes, timing, length, instrument, and arrangement role as the song develops.",
    relatedFeatures: ["arrangement", "edit", "library-search"],
    relatedArticles: ["why-editable-music-matters-more-than-better-ai-generation"],
  },
  templates: {
    title: "Music Production Templates for Faster Starts",
    description:
      "Begin with a flexible song structure and track layout, then fill, replace, shorten, or extend the arrangement as the idea develops.",
    relatedFeatures: ["plan", "arrangement", "studio-preferences"],
    relatedArticles: ["traditional-daws-vs-melodex-studio"],
  },
};
