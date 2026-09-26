import { MusicIllustration } from "@/components/illustrations/music-illustration";
import type { IllustrationKind } from "@/lib/illustrations";
import Link from "next/link";

import { Reveal } from "@/components/landing/reveal";

const surfaces = [
  {
    title: "Melodex Studio",
    body: "Arrangement, piano roll, mixer, and library in one desktop app for Mac and Windows.",
    href: "/product/desktop",
    link: "See the desktop studio",
    illustration: "studio" as IllustrationKind,
  },
  {
    title: "Copilot",
    body: "A music agent in the session. Type what you want and it writes into tracks you can still edit.",
    href: "/product/copilot",
    link: "See Copilot",
    illustration: "copilot" as IllustrationKind,
  },
  {
    title: "Export",
    body: "Leave with WAV, MIDI, and stems. Finish here, or take the session into the DAW you already use.",
    href: "/product/export",
    link: "See export",
    illustration: "export" as IllustrationKind,
  },
];

export function HomeSurfaces() {
  return (
    <section className="px-5 py-20 md:px-8 md:py-28">
      <div className="mx-auto max-w-[1180px]">
        <Reveal>
          <h2
            className="mdx-display max-w-[18ch] text-mdx-ink"
            style={{ fontSize: "clamp(2rem, 4.4vw, 3.25rem)" }}
          >
            The same session everywhere you finish
          </h2>
          <p className="mt-4 max-w-xl text-[16px] leading-relaxed text-mdx-muted">
            Use Melodex across the desktop studio, Copilot, and export — all
            connected to the same project.
          </p>
        </Reveal>

        <div className="mt-12 grid gap-4 lg:grid-cols-3">
          {surfaces.map((surface, index) => (
            <Reveal key={surface.title} delay={index * 0.05}>
              <Link
                href={surface.href}
                className="group flex h-full flex-col overflow-hidden rounded-2xl bg-mdx-surface ring-1 ring-mdx-hairline transition-colors hover:ring-black/15"
              >
                <div className="overflow-hidden bg-mdx-surface">
                  <MusicIllustration kind={surface.illustration} />
                </div>
                <div className="flex flex-1 flex-col p-5">
                  <h3 className="text-[18px] font-medium tracking-tight text-mdx-ink">
                    {surface.title}
                  </h3>
                  <p className="mt-2 flex-1 text-[14px] leading-relaxed text-mdx-muted">
                    {surface.body}
                  </p>
                  <span className="mt-4 inline-flex items-center gap-1 text-[14px] text-mdx-link">
                    {surface.link}
                    <span aria-hidden>→</span>
                  </span>
                </div>
              </Link>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
