import Link from "next/link";

import { Reveal } from "@/components/landing/reveal";

const principles = [
  {
    title: "A project, not an answer",
    body: "The result stays split into tracks, clips, notes, and sections. You can inspect it, change it, or take it apart.",
    href: "/blog/why-editable-music-matters-more-than-better-ai-generation",
  },
  {
    title: "Words for direction, tools for precision",
    body: "Use natural language for the broad move, then use the piano roll, arrangement, and mixer when the exact detail matters.",
    href: "/product/copilot",
  },
  {
    title: "Designed to hand work off",
    body: "Export a mix, individual stems, or MIDI when the next stage belongs in Ableton, Logic, FL Studio, Pro Tools, or another DAW.",
    href: "/product/export",
  },
];

export function HomeQuotes() {
  return (
    <section className="px-5 py-20 md:px-8 md:py-28">
      <div className="mx-auto max-w-[1180px]">
        <Reveal>
          <h2
            className="mdx-display max-w-[18ch] text-mdx-ink"
            style={{ fontSize: "clamp(2.1rem, 4.6vw, 3.4rem)" }}
          >
            Built for the work after the first generation.
          </h2>
        </Reveal>

        <div className="mt-12 grid gap-3 md:grid-cols-3">
          {principles.map((item, index) => (
            <Reveal key={item.title} delay={index * 0.04}>
              <Link
                href={item.href}
                className="group flex h-full flex-col rounded-2xl bg-mdx-surface p-6 ring-1 ring-mdx-hairline transition-colors hover:ring-black/15"
              >
                <h3 className="text-[18px] font-medium tracking-tight text-mdx-ink">
                  {item.title}
                </h3>
                <p className="mt-3 flex-1 text-[14px] leading-relaxed text-mdx-muted">
                  {item.body}
                </p>
                <span className="mt-5 text-[14px] text-mdx-link">Read more →</span>
              </Link>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
