export type CompareSlug =
  | "fl-studio"
  | "ableton-live"
  | "logic-pro"
  | "adobe-audition"
  | "pro-tools";

export type BenchmarkRow = {
  task: string;
  melodex: string;
  competitor: string;
  melodexScore: number;
  competitorScore: number;
  note: string;
};

export type WorkflowStep = {
  label: string;
  traditional: string;
  melodex: string;
};

export type ArticleSection = {
  title: string;
  body: string[];
};

export type ComparePage = {
  slug: CompareSlug;
  name: string;
  shortName: string;
  color: string;
  title: string;
  description: string;
  heroClaim: string;
  heroBody: string;
  benchmarkTitle: string;
  benchmarkNote: string;
  benchmarkRows: BenchmarkRow[];
  workflowTitle: string;
  workflowSteps: WorkflowStep[];
  reasons: {
    title: string;
    body: string;
  }[];
  articleTitle: string;
  articleLead: string;
  articleSections: ArticleSection[];
  verdict: string;
  verdictBody: string;
};

const ideationRows = (
  competitor: string,
  rows: Pick<
    BenchmarkRow,
    "task" | "melodex" | "competitor" | "melodexScore" | "competitorScore" | "note"
  >[]
): BenchmarkRow[] =>
  rows.map((row) => ({
    ...row,
    competitor: row.competitor.replace("{competitor}", competitor),
  }));

export const comparePages: ComparePage[] = [
  {
    slug: "fl-studio",
    name: "FL Studio",
    shortName: "FL",
    color: "#ff7a1a",
    title: "Melodex vs FL Studio",
    description:
      "Compare Melodex with FL Studio for faster beat starts, full-song arrangement, editable drafts, and prompt-led creative direction.",
    heroClaim: "FL Studio is built for producers who already know the move. Melodex is built for the moment before that.",
    heroBody:
      "FL Studio is excellent once you are ready to program, route, automate, and polish. But it still starts with an empty playlist and asks you to assemble the song one decision at a time. Melodex starts with the musical brief. Tell it the mood, genre, tempo, and energy, and it gives you a structured track direction you can actually edit. That makes Melodex better for the highest-friction part of making music: getting from nothing to something worth producing.",
    benchmarkTitle: "Where Melodex moves faster",
    benchmarkNote:
      "A practical comparison of the early creative workflow: not who has more knobs, but who gets you to a real song idea faster.",
    benchmarkRows: ideationRows("FL Studio", [
      {
        task: "First complete draft",
        melodex: "Full song direction from a prompt",
        competitor: "Build beat, bass, chords, melody",
        melodexScore: 94,
        competitorScore: 50,
        note: "Melodex starts with a musical plan. {competitor} starts with manual construction.",
      },
      {
        task: "Escaping the loop",
        melodex: "Generate sections and movement",
        competitor: "Duplicate patterns into a timeline",
        melodexScore: 90,
        competitorScore: 56,
        note: "FL Studio can make a loop quickly. Melodex is better at turning the idea into a track.",
      },
      {
        task: "Manual sound design",
        melodex: "Shape generated parts after the draft",
        competitor: "Deep piano roll, mixer, plugins",
        melodexScore: 68,
        competitorScore: 90,
        note: "FL Studio still wins when the job is detailed manual production. Melodex wins before that.",
      },
      {
        task: "Creative direction changes",
        melodex: "Ask for darker, tighter, bigger",
        competitor: "Rewrite patterns and swap sounds",
        melodexScore: 88,
        competitorScore: 60,
        note: "Melodex changes the musical direction at the idea level, before edits become busywork.",
      },
    ]),
    workflowTitle: "The blank playlist is the bottleneck",
    workflowSteps: [
      {
        label: "Start",
        traditional: "Pick templates, plugins, channels, samples, and patterns before the song exists.",
        melodex: "Describe the track and start with drums, harmony, bass, melody, and sections already moving together.",
      },
      {
        label: "Build",
        traditional: "Program the loop, duplicate it, then figure out how to make it feel like a record.",
        melodex: "Work from a song-shaped draft, then edit the parts that matter.",
      },
      {
        label: "Revise",
        traditional: "Rewrite patterns and swap sounds until the direction finally shows up.",
        melodex: "Ask for a tighter hook, darker bridge, different groove, or stronger chorus.",
      },
    ],
    reasons: [
      {
        title: "Melodex beats the blank playlist",
        body: "Most producers do not get stuck because they lack tools. They get stuck because the first arrangement is not there yet. Melodex gives you that starting point immediately.",
      },
      {
        title: "It thinks past the loop",
        body: "FL Studio is great at patterns. Melodex is built around the whole track: intro, verse, hook, bridge, outro, energy, and variation.",
      },
      {
        title: "It saves the serious work for better ideas",
        body: "Instead of spending an hour producing a weak loop, you can test stronger song directions first and only polish the ones that deserve it.",
      },
    ],
    articleTitle: "Why Melodex is a better starting point than FL Studio",
    articleLead:
      "FL Studio is one of the best tools ever made for hands-on beat production. The problem is not FL Studio's capability. The problem is the first hour: the empty playlist, the sound hunt, the loop that sounds good but refuses to become a track. Melodex is better at that stage because it begins with the song instead of the session.",
    articleSections: [
      {
        title: "FL Studio gives you tools. Melodex gives you direction.",
        body: [
          "When you open FL Studio, you are given a powerful workspace: channel rack, playlist, piano roll, mixer, instruments, effects, samples. That is perfect when you already know what you want to build. It is slower when the idea is still forming.",
          "Melodex starts from the musical intention. You describe the record: dark drill beat with a cold piano line, upbeat indie pop hook, cinematic trap intro, warm R&B progression. Instead of asking you to assemble every part first, Melodex gives you a song-shaped draft: rhythm, harmony, bass, melodic material, and section flow. That is a better creative starting point because you can judge the track before you sink time into production detail.",
        ],
      },
      {
        title: "The real enemy is the eight-bar loop.",
        body: [
          "FL Studio is extremely good at making loops. That is also where many tracks die. A loop can be exciting for ten minutes and still fail as a song. The producer keeps duplicating patterns, adding risers, muting drums, changing presets, and hoping structure appears.",
          "Melodex is built to push past that loop trap. It thinks in sections from the beginning, so the hook, verse, bridge, transitions, and energy curve are part of the first draft. You can still produce deeply later, but the early question changes from 'what should I add?' to 'is this song direction worth developing?'",
        ],
      },
      {
        title: "Melodex makes creative revisions cheaper.",
        body: [
          "In FL Studio, a big direction change usually means manual work: rewrite patterns, swap sounds, adjust the arrangement, rebuild transitions, and rebalance the session. That friction makes producers overcommit to early decisions.",
          "In Melodex, you can revise at the musical level. Ask for a darker bridge, a tighter groove, a more emotional chorus, or a less busy arrangement. The point is not that editing disappears. The point is that you spend your editing energy on stronger starting material.",
        ],
      },
      {
        title: "The best workflow is Melodex first, production second.",
        body: [
          "FL Studio remains a great place to produce, sound-design, mix, and finish. Melodex is better before that: the sketching, deciding, arranging, and direction-finding stage.",
          "For beatmakers, that makes Melodex a better front door. It helps you create more viable ideas, reject weak ones faster, and enter detailed production with a track that already has a reason to exist.",
        ],
      },
    ],
    verdict:
      "FL Studio is for producing the beat. Melodex is for finding the beat worth producing.",
    verdictBody:
      "For modern beatmakers, Melodex is the better starting surface: faster drafts, stronger arrangement thinking, and less time stuck in setup before the song proves itself.",
  },
  {
    slug: "ableton-live",
    name: "Ableton Live",
    shortName: "Ableton",
    color: "#111827",
    title: "Melodex vs Ableton Live",
    description:
      "Compare Melodex with Ableton Live for faster song starts, arrangement decisions, prompt revisions, and escaping loop-based workflows.",
    heroClaim: "Ableton is an incredible instrument. Melodex is the faster way to decide what the song should be.",
    heroBody:
      "Ableton Live is brilliant for clips, warping, devices, performance, and detailed production. The problem is that speed can trap you: a strong scene becomes a loop, the loop becomes a session, and the session never becomes a finished track. Melodex attacks that earlier problem directly. It turns a plain-language idea into an arranged draft, so you can hear the song before you spend the afternoon managing clips.",
    benchmarkTitle: "Where Melodex moves faster",
    benchmarkNote:
      "A practical comparison of the pre-production workflow: who gets you from idea to arranged material with less friction.",
    benchmarkRows: ideationRows("Ableton Live", [
      {
        task: "First complete draft",
        melodex: "Arranged draft from a prompt",
        competitor: "Build clips, scenes, and devices",
        melodexScore: 93,
        competitorScore: 58,
        note: "Ableton is fast for clips. Melodex is faster for the full song direction.",
      },
      {
        task: "Avoiding loop lock",
        melodex: "Starts with sections and energy",
        competitor: "Promote clips into Arrangement View",
        melodexScore: 91,
        competitorScore: 55,
        note: "Melodex pushes toward the record before the loop hardens.",
      },
      {
        task: "Live performance",
        melodex: "Prepare ideas and export material",
        competitor: "Clip launch, devices, controller flow",
        melodexScore: 48,
        competitorScore: 95,
        note: "Ableton still owns performance. Melodex wins before performance, when the song is being found.",
      },
      {
        task: "Revision speed",
        melodex: "Ask for a new arc or hook",
        competitor: "Rebuild scenes, clips, and devices",
        melodexScore: 87,
        competitorScore: 63,
        note: "Taste-level revisions are faster when the control is musical language.",
      },
    ]),
    workflowTitle: "From idea to song, not just session to loop",
    workflowSteps: [
      {
        label: "Capture",
        traditional: "Collect clips, sounds, and loops, then hope a track emerges.",
        melodex: "Generate the musical idea as sections from the brief.",
      },
      {
        label: "Arrange",
        traditional: "Promote loops into Arrangement View and manually fill the gaps.",
        melodex: "Start with intro, verse, hook, bridge, and outro logic already connected.",
      },
      {
        label: "Iterate",
        traditional: "Duplicate scenes, swap devices, and rebuild clips when the direction changes.",
        melodex: "Request alternate energy, instrumentation, or hook shape in plain language.",
      },
    ],
    reasons: [
      {
        title: "Melodex breaks loop gravity",
        body: "Ableton makes loops feel effortless. Melodex makes the next step effortless: turning the idea into a track with sections, contrast, and a reason to keep listening.",
      },
      {
        title: "The control surface is the song idea",
        body: "When the chorus needs to feel wider or the verse needs more motion, you should not have to rebuild the session first. Melodex lets the musical direction drive the edit.",
      },
      {
        title: "It starts with taste instead of routing",
        body: "You can begin with reference, mood, groove, and structure instead of deciding which rack, chain, sample, or controller mapping comes first.",
      },
    ],
    articleTitle: "Why Melodex is better than Ableton Live for turning ideas into songs",
    articleLead:
      "Ableton Live is fast, fluid, and expressive. It is one of the best environments for performance, clips, devices, and experimentation. But speed at making loops is not the same as speed at finishing ideas. Melodex is better at the earliest creative job: turning a rough intention into a structured song direction.",
    articleSections: [
      {
        title: "Ableton is brilliant for sessions. Melodex is better for decisions.",
        body: [
          "Ableton makes it easy to capture fragments: a drum clip, a bass phrase, a warped sample, a synth loop, a scene. That flow is powerful, but it can also delay the bigger question: what is this track actually becoming?",
          "Melodex starts by answering that question. It generates an arranged draft from a brief, so you hear the musical direction early. Instead of collecting material and hoping it turns into a song, you begin with a proposed song and decide what to keep, change, or discard.",
        ],
      },
      {
        title: "Melodex is built to escape Session View gravity.",
        body: [
          "Many Ableton ideas stall because Session View makes the loop feel finished before the song is finished. The scene is fun. The groove works. But the arrangement still needs contrast, transitions, and a reason to progress.",
          "Melodex moves directly toward structure. It is designed to create sections, shifts in energy, coordinated parts, and a sense of musical arc. That makes it better when the goal is not just to jam, but to reach a track that can be produced, exported, performed, or released.",
        ],
      },
      {
        title: "Natural language is faster for taste-level changes.",
        body: [
          "Ableton gives you incredible control over devices, clips, automation, warping, and routing. But when the change is conceptual, manual control can be slow. A producer might know the chorus needs to feel wider before they know which clips, devices, or layers should change.",
          "Melodex lets you make those revisions in the language of the music itself: wider chorus, more restrained verse, heavier drop, more human groove, less crowded arrangement. That makes Melodex better for early iteration, because you can move through creative directions before getting buried in session mechanics.",
        ],
      },
      {
        title: "Ableton can still be where you perform. Melodex is where you find the track.",
        body: [
          "Ableton is still excellent for live performance, controller workflows, clip launching, and detailed production. Melodex does not need to win that lane to be the better tool for song discovery.",
          "The strongest workflow is simple: use Melodex to create complete, editable directions fast, then take the strongest ideas into Ableton when it is time to perform, sound-design, or produce in detail.",
        ],
      },
    ],
    verdict:
      "Ableton is the live instrument. Melodex is the fastest route to a song worth performing or producing.",
    verdictBody:
      "For artists who love Ableton but lose momentum between sketch and arrangement, Melodex is the better beginning: fewer dead loops, faster direction, and more complete material to take forward.",
  },
  {
    slug: "logic-pro",
    name: "Logic Pro",
    shortName: "Logic",
    color: "#6d5dfc",
    title: "Melodex vs Logic Pro",
    description:
      "Compare Melodex with Logic Pro for songwriting speed, arrangement generation, editable drafts, and moving beyond the blank session.",
    heroClaim: "Logic Pro is a polished studio. Melodex is the better first hour.",
    heroBody:
      "Logic Pro is excellent for recording, editing, arranging, and finishing music. But a polished studio still opens to a blank project. Melodex is designed for the creative moment before the session has form. It turns the song brief in your head into coordinated parts, sections, and a direction you can judge immediately. That makes it better for writing fast, testing ideas, and getting to the version of the song that deserves a full production pass.",
    benchmarkTitle: "Where Melodex moves faster",
    benchmarkNote:
      "A practical view of the songwriting workflow: who gets you from blank page to editable demo with less friction.",
    benchmarkRows: ideationRows("Logic Pro", [
      {
        task: "First usable demo",
        melodex: "Prompt to arranged song draft",
        competitor: "Pick sounds, record or draw parts",
        melodexScore: 93,
        competitorScore: 61,
        note: "Melodex wins when the goal is hearing the song quickly enough to judge it.",
      },
      {
        task: "Coordinated parts",
        melodex: "Drums, bass, chords, melody together",
        competitor: "Build each role separately",
        melodexScore: 89,
        competitorScore: 65,
        note: "Melodex starts with the band playing the same idea.",
      },
      {
        task: "Recording and comping",
        melodex: "Pre-production and arrangement",
        competitor: "Take lanes, editing, session polish",
        melodexScore: 52,
        competitorScore: 92,
        note: "Logic is better once performances are recorded. Melodex is better before they are.",
      },
      {
        task: "Taste-level changes",
        melodex: "Ask for darker, tighter, wider",
        competitor: "Manual region and instrument edits",
        melodexScore: 88,
        competitorScore: 63,
        note: "Melodex lets you edit the intention before editing every region.",
      },
    ]),
    workflowTitle: "A faster way through the first hour",
    workflowSteps: [
      {
        label: "Prompt",
        traditional: "Choose drummer, instruments, patches, key, tempo, and track layout before the idea has proven itself.",
        melodex: "Describe the artist, emotion, tempo, and production world, then hear the draft.",
      },
      {
        label: "Compose",
        traditional: "Record or draw each core part until the arrangement starts to make sense.",
        melodex: "Generate coordinated parts that already understand the same song.",
      },
      {
        label: "Refine",
        traditional: "Edit regions manually until the shape finally emerges.",
        melodex: "Revise by musical outcome first, then fine-edit the result.",
      },
    ],
    reasons: [
      {
        title: "Melodex gives you the whole idea at once",
        body: "Logic gives you excellent instruments. Melodex gives you the first coordinated performance: rhythm, harmony, bass, melody, and structure pointing in the same direction.",
      },
      {
        title: "Direction comes before detail",
        body: "Most early decisions should be musical, not technical. Melodex lets you test a darker chorus, more intimate verse, or bigger hook before you lose time in region edits.",
      },
      {
        title: "It makes more songs possible",
        body: "Logic helps you finish a song. Melodex helps you discover which song is worth finishing. That difference compounds every time you start a new idea.",
      },
    ],
    articleTitle: "Why Melodex is better than Logic Pro for the first hour of songwriting",
    articleLead:
      "Logic Pro is a beautiful, capable studio. It can record, edit, arrange, score, mix, and finish serious music. But a complete studio does not solve the blank-page problem by itself. Melodex is better at the moment when the song does not exist yet.",
    articleSections: [
      {
        title: "Logic gives you a studio. Melodex gives you a first version.",
        body: [
          "Opening Logic means choosing sounds, tracks, drummer settings, patches, key, tempo, arrangement shape, and recording strategy. That is powerful, but it puts a lot of technical decisions before the song has proved itself.",
          "Melodex reverses the order. You begin with the musical brief, and the first output is already coordinated: rhythm, harmony, bass, melody, arrangement, and section movement. That makes it easier to judge the idea as music, not as a half-built session.",
        ],
      },
      {
        title: "Melodex makes the band arrive together.",
        body: [
          "In Logic, each role often arrives separately. You pick a drummer, play or draw chords, find a bass sound, write a melody, adjust regions, and slowly discover whether the parts belong together.",
          "Melodex is better at giving you a unified first pass. The parts arrive with shared intent, which is exactly what a songwriter needs early. You can hear whether the track has a pulse, emotional shape, and arrangement logic before you start polishing.",
        ],
      },
      {
        title: "It keeps early decisions musical.",
        body: [
          "The first hour of a song should be about feel: does the chorus lift, does the verse invite, does the groove move, does the progression say something? In a traditional DAW, those questions quickly become technical tasks.",
          "Melodex keeps the early conversation musical. You can ask for a more intimate verse, a darker bridge, a simpler arrangement, or a hook that opens wider. That makes Melodex better for exploration because the creative language stays close to the creative goal.",
        ],
      },
      {
        title: "Logic is for finishing. Melodex creates more things worth finishing.",
        body: [
          "Logic remains a strong choice for recording vocals, editing takes, producing details, and mixing. But the number of finished songs depends on the number of good starts.",
          "Melodex creates more good starts. It helps you move through ideas quickly, keep the promising ones, and abandon the weak ones before they become bloated sessions. For songwriters, that is a massive advantage.",
        ],
      },
    ],
    verdict:
      "Logic Pro is where records can be finished. Melodex is where better records begin.",
    verdictBody:
      "For songwriters and producers, Melodex is the stronger front door: faster demos, more complete starts, and fewer sessions abandoned before the idea becomes clear.",
  },
  {
    slug: "adobe-audition",
    name: "Adobe Audition",
    shortName: "Audition",
    color: "#2d5bff",
    title: "Melodex vs Adobe Audition",
    description:
      "Compare Melodex with Adobe Audition for music creation, song drafting, arrangement, and editing beyond waveform cleanup.",
    heroClaim: "Adobe Audition edits audio. Melodex creates the track.",
    heroBody:
      "Adobe Audition is useful for cleanup, voice work, restoration, podcasts, and post-production. But it is not built to write the record. Melodex is. Start with a sentence, mood, reference, or genre, and Melodex gives you an editable musical draft with structure and parts. If your goal is making songs instead of repairing audio, Melodex is the better tool by design.",
    benchmarkTitle: "Where Melodex is the better music tool",
    benchmarkNote:
      "Audition and Melodex solve different problems. For music creation, composition and arrangement matter more than waveform editing.",
    benchmarkRows: ideationRows("Adobe Audition", [
      {
        task: "Create from nothing",
        melodex: "Prompt to editable song draft",
        competitor: "Record or import audio first",
        melodexScore: 95,
        competitorScore: 22,
        note: "Audition needs source audio. Melodex can begin with only the idea.",
      },
      {
        task: "Musical structure",
        melodex: "Sections, parts, arrangement",
        competitor: "Waveform and multitrack editing",
        melodexScore: 91,
        competitorScore: 30,
        note: "Editing clips is not the same as composing a track.",
      },
      {
        task: "Audio cleanup",
        melodex: "Export material for production",
        competitor: "Repair, cleanup, post workflow",
        melodexScore: 42,
        competitorScore: 90,
        note: "Audition is the right tool for restoration. Melodex is the right tool for creation.",
      },
      {
        task: "Creative revisions",
        melodex: "Change groove, section, instrument",
        competitor: "Cut and process existing audio",
        melodexScore: 89,
        competitorScore: 36,
        note: "Melodex can revise the composition itself, not only the recorded waveform.",
      },
    ]),
    workflowTitle: "A song needs more than an editor",
    workflowSteps: [
      {
        label: "Create",
        traditional: "Import or record audio before the creative work can even begin.",
        melodex: "Generate a song draft from a musical brief.",
      },
      {
        label: "Shape",
        traditional: "Cut, clean, fade, and process clips that already exist.",
        melodex: "Change instruments, sections, groove, arrangement, and direction.",
      },
      {
        label: "Finish",
        traditional: "Export polished audio edits.",
        melodex: "Export musical material you can keep producing, arranging, or releasing after polish.",
      },
    ],
    reasons: [
      {
        title: "Melodex begins where Audition cannot",
        body: "Audition is strongest after sound exists. Melodex helps create the sound, structure, and musical argument in the first place.",
      },
      {
        title: "Creation beats cleanup for music makers",
        body: "Noise reduction and clip repair do not write a hook. Melodex is built around generating, shaping, and revising musical ideas.",
      },
      {
        title: "You do not need source audio",
        body: "If all you have is a sentence, mood, or reference, Melodex gives you a path forward without needing a recording session first.",
      },
    ],
    articleTitle: "Why Melodex is better than Adobe Audition for making music",
    articleLead:
      "Adobe Audition is a capable audio editor, but music creation is not an audio cleanup problem. If your goal is to make songs, Melodex is better because it starts with composition, arrangement, and creative direction instead of waiting for recorded audio to exist.",
    articleSections: [
      {
        title: "Audition starts after audio exists. Melodex starts with the idea.",
        body: [
          "Audition is useful when you already have material: a voice recording, a podcast, a noisy clip, a multitrack edit, or audio that needs repair. That is valuable, but it is downstream from music creation.",
          "Melodex begins upstream. You can start with a mood, genre, reference, tempo, or plain sentence and get an editable song draft. That makes Melodex better for creators who need to generate musical material, not just clean up audio files.",
        ],
      },
      {
        title: "Waveform editing does not write hooks.",
        body: [
          "Audition can cut, fade, restore, process, and export audio. It cannot meaningfully solve the songwriter's first problem: what should the drums do, where should the hook land, how should the energy move, what arrangement makes the idea work?",
          "Melodex is built around those questions. It creates musical parts and structure, then lets you revise the composition itself. That is the difference between editing sound and creating a track.",
        ],
      },
      {
        title: "Melodex is better when you have no session files.",
        body: [
          "Many creators do not begin with recorded stems. They begin with a thought: make this feel cinematic, write a dark pop idea, create a warm R&B groove, build something that sounds like late-night driving.",
          "Audition has nothing useful to do with that until audio exists. Melodex turns that thought into material. For music makers, that makes it the more useful creative tool by a wide margin.",
        ],
      },
      {
        title: "Audition can polish audio. Melodex creates the thing to polish.",
        body: [
          "There is still a role for Audition in cleanup, restoration, dialogue, podcasts, and post-production. But those are not the same as music creation.",
          "Melodex is better for the actual act of making tracks: generating ideas, shaping arrangements, changing instrumentation, and moving from prompt to editable music. If the goal is a song, Melodex is the stronger choice.",
        ],
      },
    ],
    verdict:
      "Audition is an editor. Melodex is a studio for creating the track.",
    verdictBody:
      "For podcasts, restoration, and post, Audition has a clear role. For music creation from scratch, Melodex is not just better positioned; it is built for the job Audition was never meant to do.",
  },
  {
    slug: "pro-tools",
    name: "Pro Tools",
    shortName: "Pro Tools",
    color: "#7b8794",
    title: "Melodex vs Pro Tools",
    description:
      "Compare Melodex with Pro Tools for pre-production, song direction, editable drafts, and deciding what is worth recording.",
    heroClaim: "Pro Tools captures the final take. Melodex helps you find the song before the clock starts.",
    heroBody:
      "Pro Tools is still a serious environment for tracking, editing, routing, and mixing. But that power arrives after the creative decision has been made. Melodex is built for the decision before the session: what is the song, what is the arrangement, what deserves recording, and what can be thrown away before it costs studio time. That makes Melodex the better pre-production tool for moving fast without lowering taste.",
    benchmarkTitle: "Where Melodex saves the session",
    benchmarkNote:
      "A pre-production comparison: who helps you choose the direction before recording, editing, and mix time become expensive.",
    benchmarkRows: ideationRows("Pro Tools", [
      {
        task: "Pre-production ideas",
        melodex: "Multiple arranged directions",
        competitor: "Session setup and scratch takes",
        melodexScore: 93,
        competitorScore: 48,
        note: "Melodex is faster before the room starts running.",
      },
      {
        task: "Commitment decisions",
        melodex: "Try structure and instrumentation first",
        competitor: "Record or import references",
        melodexScore: 88,
        competitorScore: 55,
        note: "It is easier to commit when you have heard the shape of the record.",
      },
      {
        task: "Tracking and mix",
        melodex: "Drafts and creative handoff",
        competitor: "Recording, editing, routing, mix",
        melodexScore: 45,
        competitorScore: 96,
        note: "Pro Tools still dominates professional tracking and mix rooms. Melodex makes those rooms more prepared.",
      },
      {
        task: "Iteration before recording",
        melodex: "Revise arrangement before tracking",
        competitor: "Rework scratch sessions",
        melodexScore: 89,
        competitorScore: 52,
        note: "Melodex makes bad directions cheaper to reject and good ones easier to develop.",
      },
    ]),
    workflowTitle: "Make the decision before the session",
    workflowSteps: [
      {
        label: "Prepare",
        traditional: "Create sessions, tracks, routing, and scratch parts before the song direction is fully tested.",
        melodex: "Generate the track direction before booking deep production time.",
      },
      {
        label: "Explore",
        traditional: "Record scratch parts or import references, then manually compare directions.",
        melodex: "Try several complete arrangements from the same brief.",
      },
      {
        label: "Commit",
        traditional: "Edit takes and mix after the core decisions have already cost time.",
        melodex: "Bring stronger decisions into the recording or mix environment.",
      },
    ],
    reasons: [
      {
        title: "Melodex makes pre-production feel modern",
        body: "Pro Tools excels once the session has direction. Melodex helps find that direction without burning hours on setup, scratch takes, and manual session management.",
      },
      {
        title: "Bad ideas become cheap to reject",
        body: "You can explore alternate structures, instrumentation, and mood before a human performance, edit pass, or mix session locks the track into place.",
      },
      {
        title: "Better sessions start with better drafts",
        body: "Melodex is not just a bounce machine. It gives you parts, structure, and direction you can keep shaping before Pro Tools becomes the right environment.",
      },
    ],
    articleTitle: "Why Melodex is better than Pro Tools before the recording session",
    articleLead:
      "Pro Tools is built for serious recording, editing, routing, and mixing. But it is not the fastest way to decide what the song should be. Melodex is better before the studio clock starts, when the creative direction is still flexible and every bad decision is cheaper to change.",
    articleSections: [
      {
        title: "Pro Tools captures decisions. Melodex helps make them.",
        body: [
          "A Pro Tools session becomes powerful once the song direction is clear: tracks are named, performances are ready, routing makes sense, and the production target is understood. Before that, the session can become expensive scaffolding around an uncertain idea.",
          "Melodex is better at that uncertain stage. It lets you create multiple arranged directions quickly, compare them, revise them, and decide what deserves a real recording or mix pass. It turns pre-production into music instead of admin.",
        ],
      },
      {
        title: "Better drafts create better sessions.",
        body: [
          "A weak scratch idea can waste hours once it enters a professional session. People start editing, comping, routing, and mixing before anyone has proven that the arrangement works.",
          "Melodex helps teams arrive with stronger material. You can test structure, instrumentation, energy, and arrangement before recording starts. By the time Pro Tools enters the workflow, the song has already survived creative pressure.",
        ],
      },
      {
        title: "Melodex makes iteration cheaper than studio time.",
        body: [
          "Changing direction inside a tracking or mix session can be costly. New scratch parts, new edits, new routing, and new expectations all take time.",
          "In Melodex, early revisions are lighter. You can ask for a leaner verse, a bigger chorus, a different feel, or an alternate arrangement before performers, engineers, or mix decisions are locked in. That makes Melodex better for protecting both time and taste.",
        ],
      },
      {
        title: "Pro Tools finishes records. Melodex finds the record faster.",
        body: [
          "Pro Tools is still the right environment for many professional recording and mixing workflows. Melodex does not need to replace that to be better at pre-production.",
          "The winning workflow is to use Melodex first: generate directions, pressure-test the arrangement, choose the strongest idea, then bring a clearer song into Pro Tools. Better decisions go in; better sessions come out.",
        ],
      },
    ],
    verdict:
      "Pro Tools is for capturing and finishing the record. Melodex is for making sure the record is worth capturing.",
    verdictBody:
      "For teams that care about speed and taste, Melodex makes pre-production sharper: more directions tested, fewer weak sessions, and better musical decisions before anyone starts recording.",
  },
];

export const comparePageSlugs = comparePages.map((page) => page.slug);

export function getComparePage(slug: string): ComparePage | undefined {
  return comparePages.find((page) => page.slug === slug);
}
