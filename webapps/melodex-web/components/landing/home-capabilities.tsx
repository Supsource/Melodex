import { Reveal } from "@/components/landing/reveal";

const capabilities = [
  {
    title: "Built to produce a real session",
    body: "Start with a hook, loop, or reference and get drums, bass, chords, and melody arranged on an editable timeline — not a flattened audio file.",
  },
  {
    title: "Keeps the song in context",
    body: "Every pass understands tempo, key, section energy, and the parts already playing, so a new bassline or hook still belongs in the same record.",
  },
  {
    title: "Adapts to how you produce",
    body: "Set your defaults for feel, groove, loudness, genre, and arrangement density, then let Melodex apply that taste across future sessions.",
  },
  {
    title: "Finish inside the idea",
    body: "Keep shaping the song in Melodex with editable parts, arrangement-aware changes, and clean exports when the track is ready to share or finish.",
  },
];

export function HomeCapabilities() {
  return (
    <section className="px-5 py-20 md:px-8 md:py-28">
      <div className="mx-auto max-w-[1180px]">
        <Reveal>
          <h2
            className="mdx-display max-w-[16ch] text-mdx-ink"
            style={{ fontSize: "clamp(2rem, 4.4vw, 3.25rem)" }}
          >
            A production workflow built around an agent
          </h2>
        </Reveal>

        <div className="mt-12 grid gap-4 sm:grid-cols-2">
          {capabilities.map((item, index) => (
            <Reveal key={item.title} delay={index * 0.04}>
              <article className="h-full rounded-2xl bg-mdx-surface p-6 ring-1 ring-mdx-hairline md:p-8">
                <h3 className="text-[18px] font-medium tracking-tight text-mdx-ink">
                  {item.title}
                </h3>
                <p className="mt-3 max-w-md text-[14px] leading-relaxed text-mdx-muted md:text-[15px]">
                  {item.body}
                </p>
              </article>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
