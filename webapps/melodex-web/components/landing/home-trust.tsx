const daws = [
  { src: "/externalLogos/Ableton-Logo.png", alt: "Ableton Live" },
  { src: "/externalLogos/Logicpro-icon.png", alt: "Logic Pro" },
  { src: "/externalLogos/FlStudio.png", alt: "FL Studio" },
  { src: "/externalLogos/cubase.webp", alt: "Cubase" },
  { src: "/externalLogos/ProTools.svg", alt: "Pro Tools" },
];

export function HomeTrust() {
  return (
    <section className="px-5 py-16 md:px-8 md:py-20">
      <div className="mx-auto max-w-[1180px] text-center">
        <p className="text-[13px] font-medium tracking-[-0.01em] text-mdx-muted">
          Trusted every day by people who finish in the DAW they already use
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3 sm:gap-4">
          {daws.map((daw) => (
            <div
              key={daw.alt}
              className="flex h-12 items-center justify-center rounded-xl bg-white/[0.04] px-5 ring-1 ring-mdx-hairline"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={daw.src}
                alt={daw.alt}
                className="h-6 w-auto max-w-[92px] object-contain opacity-80 brightness-0 invert"
              />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
