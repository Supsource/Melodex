import Image from "next/image";
import Link from "next/link";

import { Reveal } from "@/components/landing/reveal";

const surfaces = [
  {
    title: "Melodex Studio",
    body: "Arrangement, piano roll, mixer, and library in one desktop app for Mac and Windows.",
    href: "/download",
    link: "Download the studio",
    src: "/product/arrangement.png",
    alt: "Melodex Studio arrangement",
  },
  {
    title: "Copilot",
    body: "A music agent in the session. Type what you want and it writes into tracks you can still edit.",
    href: "/product#copilot",
    link: "See Copilot",
    src: "/product/copilot.png",
    alt: "Copilot in Melodex",
  },
  {
    title: "Export",
    body: "Leave with WAV, MIDI, and stems. Finish here, or take the session into the DAW you already use.",
    href: "/product",
    link: "See export",
    src: "/product/export.png",
    alt: "Export from Melodex Studio",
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
                className="group flex h-full flex-col overflow-hidden rounded-2xl bg-mdx-surface ring-1 ring-mdx-hairline transition-colors hover:ring-white/16"
              >
                <div className="overflow-hidden bg-black">
                  <Image
                    src={surface.src}
                    alt={surface.alt}
                    width={1470}
                    height={900}
                    className="aspect-[16/10] h-auto w-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.02]"
                  />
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
