import { Reveal } from "@/components/landing/reveal";

const quotes = [
  {
    text: "It was night and day from bouncing one MP3 after another. I finally had tracks I could mute, swap, and finish.",
    name: "Independent producer",
    role: "Early session",
  },
  {
    text: "The piano roll is still the piano roll. The difference is I don't start from a blank playlist every time.",
    name: "Beatmaker",
    role: "Bedroom studio",
  },
  {
    text: "I can hand stems to a mixer the same afternoon. If it doesn't leave the studio, it isn't a song yet.",
    name: "Film composer",
    role: "Cue work",
  },
  {
    text: "Copilot writes into the session. I keep the kick, rewrite the hook, and export MIDI like I always did.",
    name: "Songwriter",
    role: "Band demos",
  },
  {
    text: "Hobby was enough to see if the music was mine. Creator is what I use when I actually ship.",
    name: "Artist",
    role: "Releases",
  },
  {
    text: "The useful part isn't that it can write a loop. It's that I can keep talking to the same project.",
    name: "Sound designer",
    role: "Trailers",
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
                <figcaption className="mt-6 text-[12px] text-mdx-muted">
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
