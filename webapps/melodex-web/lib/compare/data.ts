export type CompareSlug =
  | "fl-studio"
  | "ableton-live"
  | "logic-pro"
  | "adobe-audition"
  | "pro-tools";

export type ComparisonRow = {
  topic: string;
  competitor: string;
  melodex: string;
};

export type ComparePage = {
  slug: CompareSlug;
  name: string;
  shortName: string;
  color: string;
  title: string;
  seoTitle: string;
  description: string;
  heroClaim: string;
  heroBody: string;
  comparisonTitle: string;
  comparisonIntro: string;
  rows: ComparisonRow[];
  sections: { title: string; body: string[] }[];
  workflowTitle: string;
  workflowSteps: {
    label: string;
    competitor: string;
    melodex: string;
  }[];
  takeaway: string;
  takeawayBody: string;
};

export const comparePages: ComparePage[] = [
  {
    slug: "fl-studio",
    name: "FL Studio",
    shortName: "FL Studio",
    color: "#ff7a1a",
    title: "Melodex vs FL Studio",
    seoTitle: "Melodex vs FL Studio: AI DAW Workflow",
    description:
      "Compare Melodex and FL Studio for beat creation, editable MIDI, song arrangement, natural-language revisions, plug-ins, mixing, and export workflows.",
    heroClaim: "Melodex and FL Studio start at different parts of the production process.",
    heroBody:
      "FL Studio is a mature DAW for hands-on pattern programming, sound design, plug-ins, mixing, and finishing. Melodex starts earlier: describe a musical direction, receive a structured multitrack draft, and revise its tracks and sections in words or MIDI. Producers can use either tool on its own, or sketch in Melodex and continue detailed production in FL Studio.",
    comparisonTitle: "AI-assisted drafting and hands-on beat production",
    comparisonIntro:
      "The useful distinction is not which app has more features. It is whether you want to construct the first arrangement manually or begin with an editable proposal.",
    rows: [
      { topic: "Starting point", competitor: "Empty project, template, pattern, or sample", melodex: "A prompt, reference, loop, or editable session" },
      { topic: "Core control", competitor: "Channel Rack, Playlist, Piano Roll, mixer, and plug-ins", melodex: "Natural-language direction plus timeline, MIDI, piano roll, and mixer" },
      { topic: "Arrangement", competitor: "Build and place patterns manually", melodex: "Start with coordinated sections and revise them in place" },
      { topic: "Finishing", competitor: "Deep plug-in, automation, routing, and mixing workflow", melodex: "Built-in production tools or export WAV, stems, and MIDI" },
    ],
    sections: [
      {
        title: "Where FL Studio fits",
        body: [
          "FL Studio is designed for producers who want direct control over patterns, samples, synthesis, automation, routing, and mix decisions. Its Piano Roll and plug-in ecosystem support detailed production from the first beat through the final bounce.",
          "That depth matters when you already know the move you want to make and want to make it by hand.",
        ],
      },
      {
        title: "Where Melodex fits",
        body: [
          "Melodex is designed for the stage when the direction is clearer than the implementation. A prompt can become separate drums, bass, harmony, melody, and song sections rather than a single audio file.",
          "Because those parts remain structured, you can ask for a quieter intro or a stronger chorus, inspect the result, edit the MIDI, undo it, or export the material.",
        ],
      },
      {
        title: "Using them together",
        body: [
          "Use Melodex to test song directions and arrange a draft. Export MIDI or stems when you want FL Studio's instruments, plug-ins, automation, and detailed mix workflow.",
        ],
      },
    ],
    workflowTitle: "One practical Melodex-to-FL Studio workflow",
    workflowSteps: [
      { label: "Sketch", competitor: "Program the first patterns and choose sounds in FL Studio.", melodex: "Describe the beat and generate an editable, sectioned draft." },
      { label: "Revise", competitor: "Rewrite patterns and rearrange the Playlist directly.", melodex: "Revise a section in words or edit its notes on the timeline." },
      { label: "Finish", competitor: "Mix and master inside the FL Studio project.", melodex: "Export MIDI, stems, or a mix to FL Studio when deeper production is useful." },
    ],
    takeaway: "Choose the starting point that matches the job.",
    takeawayBody:
      "FL Studio offers deep manual production. Melodex offers a route from musical intent to an editable arrangement. The export path lets one feed the other.",
  },
  {
    slug: "ableton-live",
    name: "Ableton Live",
    shortName: "Ableton Live",
    color: "#111827",
    title: "Melodex vs Ableton Live",
    seoTitle: "Melodex vs Ableton Live: AI DAW Workflow",
    description:
      "Compare Melodex and Ableton Live for song ideation, clips, arrangement, natural-language music editing, performance, devices, MIDI, and stems.",
    heroClaim: "Melodex proposes the song. Ableton Live gives you a deep environment to build and perform it.",
    heroBody:
      "Ableton Live is built around clips, devices, warping, performance, and detailed production. Melodex turns a musical brief into an editable arrangement with tracks and sections, then lets you revise that project in words or MIDI. The two workflows can meet through MIDI and stem export.",
    comparisonTitle: "Arranged drafts and clip-based production",
    comparisonIntro:
      "Both tools work with editable musical material, but they optimize different moments: Melodex for deciding on a direction, Ableton Live for building, manipulating, and performing it in detail.",
    rows: [
      { topic: "Starting point", competitor: "Clips, scenes, samples, devices, or a template", melodex: "A prompt, reference, loop, or existing structured project" },
      { topic: "Core control", competitor: "Session View, Arrangement View, devices, and automation", melodex: "Natural language, arrangement, MIDI, piano roll, and mixer" },
      { topic: "Performance", competitor: "Clip launching, controller workflows, and live sets", melodex: "Prepare and export editable musical material" },
      { topic: "Handoff", competitor: "Native Live project and audio/MIDI export", melodex: "WAV, stems, and MIDI for continued work in Live" },
    ],
    sections: [
      { title: "Where Ableton Live fits", body: ["Ableton Live supports exploratory clip workflows, audio warping, sound design, automation, controller integration, and live performance. It is well suited to producers who want direct access to every device and event."] },
      { title: "Where Melodex fits", body: ["Melodex begins with the musical brief and returns a song-shaped project. It is useful when you want to hear coordinated rhythm, harmony, melody, and sections before choosing every device and clip yourself.", "Follow-up directions act on the current project, so the draft remains material to edit rather than a result to accept whole."] },
      { title: "Using them together", body: ["Draft and compare arrangements in Melodex, then export the selected MIDI and stems into Ableton Live for devices, warping, performance, automation, and mix work."] },
    ],
    workflowTitle: "One practical Melodex-to-Ableton workflow",
    workflowSteps: [
      { label: "Direction", competitor: "Collect clips and scenes until the track's direction emerges.", melodex: "State the direction and hear it as connected song sections." },
      { label: "Development", competitor: "Move material between Session and Arrangement views.", melodex: "Revise sections while the parts remain tied to one project." },
      { label: "Production", competitor: "Use Live's devices, automation, warping, and performance tools.", melodex: "Export the chosen MIDI or stems into Live for that stage." },
    ],
    takeaway: "Melodex can sit before Ableton Live, not compete with every part of it.",
    takeawayBody:
      "Use Melodex when you want a structured proposal to react to. Use Ableton Live when you want its detailed production and performance environment.",
  },
  {
    slug: "logic-pro",
    name: "Logic Pro",
    shortName: "Logic Pro",
    color: "#6b63ff",
    title: "Melodex vs Logic Pro",
    seoTitle: "Melodex vs Logic Pro: AI DAW Workflow",
    description:
      "Compare Melodex and Logic Pro for songwriting, recording, editable MIDI, arrangement, natural-language revisions, mixing, instruments, and stems.",
    heroClaim: "Melodex helps shape the first draft. Logic Pro supports the recording and production work around it.",
    heroBody:
      "Logic Pro is a full production environment for recording, MIDI, instruments, arranging, scoring, mixing, and finishing. Melodex is built around turning a plain-language idea into structured musical material that can still be revised. Exported MIDI and stems make a practical bridge between them.",
    comparisonTitle: "Natural-language ideation and full studio production",
    comparisonIntro:
      "The difference is mostly one of entry point. Logic Pro begins with a studio project and direct tools; Melodex can begin with the description of the music you want to hear.",
    rows: [
      { topic: "Starting point", competitor: "Blank project, template, recording, loop, or MIDI", melodex: "A musical description, reference, loop, or existing project" },
      { topic: "Recording", competitor: "Multitrack audio recording, comping, and editing", melodex: "Composition, arrangement, import, and editable generated parts" },
      { topic: "Instruments and mix", competitor: "Broad instrument, effect, automation, and mixer environment", melodex: "Built-in palette and mix tools focused on the editable draft" },
      { topic: "Handoff", competitor: "Native Logic project and standard exports", melodex: "WAV, stems, and MIDI for continued production in Logic" },
    ],
    sections: [
      { title: "Where Logic Pro fits", body: ["Logic Pro supports recording, comping, MIDI programming, scoring, sound design, automation, mixing, and mastering in one mature environment. It is a strong home for performances and detailed production decisions."] },
      { title: "Where Melodex fits", body: ["Melodex focuses on getting from an idea to editable material. It can propose the first arrangement, keep its tracks and MIDI visible, and apply follow-up directions to a specific section or part.", "That makes it useful for testing song directions before committing to recording and production detail."] },
      { title: "Using them together", body: ["Develop the composition and arrangement in Melodex, then export MIDI or stems to Logic Pro for recording, instruments, automation, mixing, and finishing."] },
    ],
    workflowTitle: "One practical Melodex-to-Logic workflow",
    workflowSteps: [
      { label: "Write", competitor: "Record or program the first musical parts in Logic Pro.", melodex: "Describe the idea and receive coordinated editable parts." },
      { label: "Arrange", competitor: "Build sections and transitions on Logic's timeline.", melodex: "Revise the proposed sections and energy in the same project." },
      { label: "Produce", competitor: "Record, automate, mix, and finish in Logic Pro.", melodex: "Export the chosen parts as MIDI or stems for the production pass." },
    ],
    takeaway: "Melodex is an optional front end to a Logic Pro production workflow.",
    takeawayBody:
      "It does not replace Logic Pro's recording and mixing depth. It gives songwriters another way to reach material worth recording and producing.",
  },
  {
    slug: "adobe-audition",
    name: "Adobe Audition",
    shortName: "Adobe Audition",
    color: "#7c3aed",
    title: "Melodex vs Adobe Audition",
    seoTitle: "Melodex vs Adobe Audition: Music Creation",
    description:
      "Compare Melodex and Adobe Audition for music creation, composition, MIDI, multitrack audio editing, restoration, podcast work, and export.",
    heroClaim: "Melodex creates structured music projects. Adobe Audition edits and restores recorded audio.",
    heroBody:
      "These products solve different problems. Adobe Audition is an audio editor for recording, cleanup, restoration, podcasts, and post-production. Melodex is a music production environment that turns an idea into editable tracks, MIDI, and song sections. The right choice depends on whether the work begins before or after audio has been recorded.",
    comparisonTitle: "Music composition and audio post-production",
    comparisonIntro:
      "This is less a feature race than a category distinction: Melodex works upstream on musical structure; Audition works downstream on recorded audio.",
    rows: [
      { topic: "Starting material", competitor: "Recorded speech, music, or other audio", melodex: "A music brief, reference, loop, MIDI, or project" },
      { topic: "Primary job", competitor: "Audio editing, cleanup, restoration, and post", melodex: "Composition, arrangement, and editable music production" },
      { topic: "Musical structure", competitor: "Multitrack audio clips and waveforms", melodex: "Sections, tracks, instruments, clips, and MIDI notes" },
      { topic: "Typical output", competitor: "Edited or mixed audio", melodex: "Editable project, WAV, stems, and MIDI" },
    ],
    sections: [
      { title: "Where Adobe Audition fits", body: ["Adobe Audition is designed for detailed waveform editing, noise reduction, restoration, voice work, podcasts, broadcast, and audio post-production."] },
      { title: "Where Melodex fits", body: ["Melodex is designed to create and revise the music itself. It works with arrangement, harmony, rhythm, melody, instruments, and MIDI before those decisions become a finished waveform."] },
      { title: "When both may be useful", body: ["Create and export a piece from Melodex, then use Audition when the next job is editing a rendered file, cleaning dialogue, or assembling a post-production session."] },
    ],
    workflowTitle: "Two different places in an audio workflow",
    workflowSteps: [
      { label: "Create", competitor: "Begin after audio exists or record it into Audition.", melodex: "Begin with the musical direction and create editable parts." },
      { label: "Shape", competitor: "Cut, clean, restore, and process waveforms.", melodex: "Change notes, instruments, tracks, and song sections." },
      { label: "Deliver", competitor: "Export the edited audio or post-production mix.", melodex: "Export a mix, stems, or MIDI for the next stage." },
    ],
    takeaway: "Choose based on whether you are creating music or editing recorded audio.",
    takeawayBody:
      "Melodex is built for composition and arrangement. Adobe Audition is built for audio editing and post-production.",
  },
  {
    slug: "pro-tools",
    name: "Pro Tools",
    shortName: "Pro Tools",
    color: "#5b4fe8",
    title: "Melodex vs Pro Tools",
    seoTitle: "Melodex vs Pro Tools: AI Pre-Production",
    description:
      "Compare Melodex and Pro Tools for songwriting, pre-production, recording, editing, arrangement, natural-language revisions, mixing, MIDI, and stems.",
    heroClaim: "Melodex supports pre-production decisions. Pro Tools supports recording, editing, and mixing at studio depth.",
    heroBody:
      "Pro Tools is designed for professional recording, audio editing, routing, collaboration, and mixing. Melodex is designed for the earlier stage when the song, arrangement, and parts are still flexible. A team can develop an editable draft in Melodex and export stems or MIDI before the recording or mix session begins.",
    comparisonTitle: "AI-assisted pre-production and studio production",
    comparisonIntro:
      "The workflows are complementary when the goal is to make the musical decisions before expensive or detailed studio work begins.",
    rows: [
      { topic: "Starting point", competitor: "Recording session, template, imported audio, or MIDI", melodex: "A brief, reference, loop, or structured music project" },
      { topic: "Primary job", competitor: "Recording, editing, routing, collaboration, and mixing", melodex: "Song ideation, arrangement, and editable draft revision" },
      { topic: "Revision", competitor: "Direct edits to performances, clips, automation, and mix", melodex: "Natural-language or direct MIDI edits to tracks and sections" },
      { topic: "Handoff", competitor: "Professional session and standard audio exports", melodex: "WAV, stems, and MIDI for a Pro Tools session" },
    ],
    sections: [
      { title: "Where Pro Tools fits", body: ["Pro Tools supports multitrack recording, detailed audio editing, routing, session exchange, and mix workflows used in professional studios and post-production environments."] },
      { title: "Where Melodex fits", body: ["Melodex helps turn a brief into a structured musical draft before performances, takes, and mix decisions are locked in. Producers can compare arrangements and revise parts while the project remains MIDI- and section-aware."] },
      { title: "Using them together", body: ["Use Melodex during writing and pre-production, then export stems or MIDI into Pro Tools for recording, editing, routing, collaboration, and the final mix."] },
    ],
    workflowTitle: "One practical Melodex-to-Pro Tools workflow",
    workflowSteps: [
      { label: "Pre-production", competitor: "Prepare a session and record or import the initial material.", melodex: "Generate and compare editable arrangements before the session." },
      { label: "Decision", competitor: "Restructure recorded material inside the production session.", melodex: "Resolve song sections, parts, and instrumentation while changes are lightweight." },
      { label: "Session", competitor: "Track, edit, route, collaborate, and mix in Pro Tools.", melodex: "Export the chosen stems and MIDI into the studio session." },
    ],
    takeaway: "Melodex can clarify the song before the Pro Tools session starts.",
    takeawayBody:
      "Pro Tools remains the environment for recording and mix depth. Melodex adds an editable, language-driven pre-production stage.",
  },
];

export const comparePageSlugs = comparePages.map((page) => page.slug);

export function getComparePage(slug: string): ComparePage | null {
  return comparePages.find((page) => page.slug === slug) ?? null;
}
