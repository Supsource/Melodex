const daws = [
  { src: "/externalLogos/Ableton-Logo.png", alt: "Ableton Live" },
  { src: "/externalLogos/Logicpro-icon.png", alt: "Logic Pro" },
  { src: "/externalLogos/FlStudio.png", alt: "FL Studio" },
  { src: "/externalLogos/cubase.webp", alt: "Cubase" },
  { src: "/externalLogos/ProTools.svg", alt: "Pro Tools" },
];

export function HomeTrust() {
  return (
    <section className="bg-mdx-canvas px-5 py-16 md:px-8 md:py-20">
      <div className="mx-auto max-w-[1180px] text-center">
        <p className="text-[13px] text-mdx-muted">
          Built to leave for the DAW you already use
        </p>
        <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
          {daws.map((daw) => (
            <div
              key={daw.alt}
              className="flex h-12 items-center justify-center rounded-[4px] bg-[#eceae4] px-5"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={daw.src}
                alt={daw.alt}
                className="h-6 w-auto max-w-[92px] object-contain opacity-80 grayscale"
              />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
