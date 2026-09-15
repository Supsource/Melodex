import { Reveal } from "@/components/landing/reveal";

const capabilities = [
  {
    title: "Built to drive a real session",
    body: "From a first hook to a full arrangement, Copilot writes drums, bass, chords, and melody onto a timeline you can still edit — not a dead MP3.",
  },
  {
    title: "Designed for the project, not a file",
    body: "Every pass stays aware of tempo, key, and the parts around it. Mute the kick, rewrite the hook, keep going in the same song.",
  },
  {
    title: "Adapts to how you produce",
    body: "Teach Melodex your defaults — feel, loudness, how a verse should sit — and it applies them the next time it writes.",
  },
  {
    title: "Made for finishing",
    body: "Bounce a mix, stems, or MIDI and open it in Ableton, Logic, FL Studio, Cubase, or Pro Tools the same afternoon.",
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
            The best way to write with an agent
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
