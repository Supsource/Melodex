export const CAREERS_APPLY_HREF = "https://x.com/MelodexStudio";
export const CAREERS_APPLY_HANDLE = "@MelodexStudio";

export type CareerJob = {
  slug: string;
  title: string;
  team: string;
  location: string;
  type: string;
  experience: string;
  excerpt: string;
  seoTitle: string;
  description: string;
  about: string[];
  responsibilities: string[];
  requirements: string[];
  niceToHave: string[];
};

export const careerOffer = [
  "Pay is competitive, and it follows the work. We also cover a home setup, so you can put together a proper desk, monitor, chair, and the basics of a working studio.",
  "The roles are completely remote. There is no office to relocate to and no days-in-building requirement. The team is small, the product is a desktop studio producers already use, and you will own problems from one end to the other.",
];

export const careerApply = [
  `There is no application portal. DM ${CAREERS_APPLY_HANDLE} on X, say which role you want, and include a short note on why the work interests you. Add a link to something you have built, whether that is GitHub, a portfolio, a paper, a track, or a demo. A concise message is enough. We read every one.`,
];

export const careerJobs: CareerJob[] = [
  {
    slug: "full-stack-engineer-desktop-product",
    title: "Full stack engineer, Desktop Product",
    team: "Desktop Product",
    location: "Remote",
    type: "Full-time",
    experience: "1+ years",
    excerpt:
      "Build the Melodex Studio desktop DAW, from the arrangement and piano roll through the mixer, Copilot, and the path from an idea to an exported track.",
    seoTitle: "Full Stack Engineer, Desktop Product",
    description:
      "Melodex Studio is hiring a remote full stack engineer for the desktop DAW. You will work on arrangement, MIDI, the mixer, Copilot, and export in Electron, React, and TypeScript. At least one year of experience. Apply by DM on X.",
    about: [
      "Melodex Studio is an AI-native desktop DAW. Producers start from language, then keep working in a real project of tracks, MIDI, arrangement, instruments, mix, and export. The desktop app is the product, and this role is for someone who wants to own that surface.",
      "You will work across the Electron app, mostly in React and TypeScript. That covers the renderer, the main process, IPC, project files, playback, and the web surfaces that sign people in, bill them, and get the app onto their machines.",
      "We are a small team, and the work is concrete. A producer should be able to open the studio, change a part, and leave with something they can keep.",
    ],
    responsibilities: [
      "You will ship features across the studio, including the arrangement, piano roll, mixer, library, export, and Copilot. Much of that work is React in the renderer and Electron in the main process, tuned so the studio feels fast, stable, and precise.",
      "You will also take on the desktop problems that only show up in a real app, from windows, files, updates, and shortcuts to audio devices and the differences between Mac and Windows. When the product needs it, you will help with the web app too, from auth and downloads to billing and the pages that stay connected to the desktop.",
      "The job is to take a feature from a rough idea to something a producer can actually use, including the awkward last stretch.",
    ],
    requirements: [
      "We are looking for at least a year of professional software engineering, with strong TypeScript and React, and a record of shipping product that real people use. You should be comfortable working on your own in a small, fully remote team.",
      "We care about how the interface feels. Timing, keyboard flow, empty states, and the tenth hour in the tool matter as much as the first demo.",
    ],
    niceToHave: [
      "Experience with Electron or another desktop runtime is useful, as is time spent on audio, MIDI, or music software. So is canvas or WebGL work, a custom timeline, native macOS or Windows experience, and full-stack web with Next.js or something similar. If you make music, even casually, that helps.",
    ],
  },
  {
    slug: "ai-ml-engineer",
    title: "AI/ML engineer",
    team: "Tansen / Copilot",
    location: "Remote",
    type: "Full-time",
    experience: "1+ years",
    excerpt:
      "Build models that edit structured music projects, working with tracks, sections, and MIDI so a change still respects what the producer asked to keep.",
    seoTitle: "AI/ML Engineer",
    description:
      "Melodex Studio is hiring a remote AI/ML engineer to work on Tansen and Copilot. You will build models that edit structured MIDI projects. At least one year of experience. Apply by DM on X.",
    about: [
      "Melodex keeps the song as a project. Tansen is the model layer that has to understand tracks, sections, MIDI, and a request like making the chorus bigger while leaving the vocal melody alone.",
      "This role is for someone who wants to make models that edit music. You will work on training, evaluation, and inference, and on the path that turns a producer’s request into a scoped, undoable change inside the studio.",
      "The interesting problems are musical. Keeping a melody intact, changing the energy of one section, and checking whether an edit still holds together two minutes later matter more to us than a prettier demo clip.",
    ],
    responsibilities: [
      "You will train, evaluate, and ship models that work on structured music, from notes, rhythm, and harmony through arrangement and section-level edits. Copilot should turn a natural-language request into a musical plan that respects what the producer asked to keep.",
      "Evaluation has to go further than whether something sounds fine. You will look at whether constraints were followed, whether the song still holds together, and whether the edit is actually usable. The data is real session history, including accepts, undos, tweaks, and the gap between a good loop and a finished arrangement.",
      "You will work with the desktop team so the models land in the product as tools producers can use.",
    ],
    requirements: [
      "We are looking for at least a year of machine learning engineering or research, with hands-on Python and a modern stack such as PyTorch. You should have trained or fine-tuned models yourself, and you should be able to set up evaluation, look at failures, and keep iterating. The team is small and fully remote, so you will own a problem from start to finish.",
    ],
    niceToHave: [
      "Work in music information retrieval, symbolic MIDI, audio models, or sequence models is useful. So is experience with transformers, diffusion, or other generative models, and with production inference, latency, and shipping a model into a product. Music theory, composition, time in a DAW, or generation that has to follow constraints will help.",
    ],
  },
];

export const careerJobSlugs = careerJobs.map((job) => job.slug);

export function getCareerJob(slug: string): CareerJob | undefined {
  return careerJobs.find((job) => job.slug === slug);
}

export function jobDescriptionHtml(job: CareerJob): string {
  const escape = (value: string) =>
    value
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  const paragraphs = (items: string[]) =>
    items.map((item) => `<p>${escape(item)}</p>`).join("");

  return [
    paragraphs(job.about),
    "<h3>What you will do</h3>",
    paragraphs(job.responsibilities),
    "<h3>Requirements</h3>",
    paragraphs(job.requirements),
    "<h3>Good to have</h3>",
    paragraphs(job.niceToHave),
    "<h3>What we offer</h3>",
    paragraphs(careerOffer),
    "<h3>How to apply</h3>",
    paragraphs(careerApply),
  ].join("");
}
