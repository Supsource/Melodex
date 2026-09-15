import { Reveal } from "@/components/landing/reveal";

const quotes = [
  {
    text: "I mostly use it to get unstuck. If the first idea is boring, I ask for another direction instead of staring at the same loop for an hour.",
    name: "Tristan Rhee",
    role: "Beat maker",
  },
  {
    text: "It still lands in a session I can edit, which is the important part. I don't want a finished MP3. I want something I can mess with.",
    name: "Sayan Banerjee",
    role: "Producer",
  },
  {
    text: "The useful part is speed. I can try three versions of a cue before lunch and keep the one that actually feels like a scene.",
    name: "Tiffany Fong",
    role: "Producer",
  },
  {
    text: "I don't keep everything it makes. That's kind of the point. It gives me enough to react to, then I replace what sounds too obvious.",
    name: "Ryan Kennedy",
    role: "Beat maker",
  },
  {
    text: "For quick sketches it's just faster than opening a template and pretending I know where the track is going.",
    name: "Alex Olim",
    role: "Beat maker",
  },
  {
    text: "I like that I can say 'less busy' or 'make the hook lift' and stay in the same idea instead of starting a new file.",
    name: "Daniel Kwon",
    role: "Producer",
  },
];

export function HomeQuotes() {
  return (
    <section className="px-5 py-20 md:px-8 md:py-28">
      <div className="mx-auto max-w-[1180px]">
        <Reveal>
          <h2
            className="mdx-display text-center text-mdx-ink"
            style={{ fontSize: "clamp(2.1rem, 4.6vw, 3.4rem)" }}
          >
            The new way to make music.
          </h2>
        </Reveal>

        <div className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {quotes.map((quote, index) => (
            <Reveal key={quote.name} delay={index * 0.04}>
              <figure className="flex h-full flex-col rounded-2xl bg-mdx-surface p-6 ring-1 ring-mdx-hairline">
                <blockquote className="text-[14px] leading-relaxed text-mdx-ink">
                  “{quote.text}”
                </blockquote>
                <figcaption className="mt-auto pt-6 text-[12px] text-mdx-muted">
                  <span className="block text-mdx-ink">{quote.name}</span>
                  {quote.role}
                </figcaption>
              </figure>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
