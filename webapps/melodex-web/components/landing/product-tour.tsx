import Image from "next/image";
import { StoreGhost, StorePill } from "@/components/landing/store";
import { cn } from "@/lib/utils";

function Shot({
  src,
  alt,
  width,
  height,
  priority,
  className,
}: {
  src: string;
  alt: string;
  width: number;
  height: number;
  priority?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-[24px] bg-black",
        className
      )}
    >
      <Image
        src={src}
        alt={alt}
        width={width}
        height={height}
        className="h-full w-full object-cover object-top"
        sizes="(min-width: 1440px) 1440px, 100vw"
        priority={priority}
      />
    </div>
  );
}

function Copy({
  kicker,
  title,
  body,
  tone,
}: {
  kicker?: string;
  title: string;
  body: string;
  tone: "light" | "dark";
}) {
  return (
    <div className="max-w-xl">
      {kicker ? (
        <p
          className={cn(
            "text-[14px] font-medium tracking-[-0.14px]",
            tone === "dark" ? "text-[#b28735]" : "text-[#5d6c7b]"
          )}
        >
          {kicker}
        </p>
      ) : null}
      <h2
        className={cn(
          "font-medium tracking-tight",
          kicker && "mt-3",
          tone === "dark" ? "text-white" : "text-[#1c2b33]"
        )}
        style={{ fontSize: "clamp(1.75rem, 3.4vw, 3rem)", lineHeight: 1.2 }}
      >
        {title}
      </h2>
      <p
        className={cn(
          "mt-4 max-w-[34rem] text-[18px] leading-[1.44]",
          tone === "dark" ? "text-white/70" : "text-[#5d6c7b]"
        )}
      >
        {body}
      </p>
    </div>
  );
}

export function ProductTour() {
  return (
    <article>
      <section className="bg-black px-6 pb-8 pt-32 text-center md:px-10 md:pb-10 md:pt-40">
        <div className="mx-auto max-w-[720px]">
          <h1
            className="font-medium tracking-tight text-white"
            style={{
              fontSize: "clamp(2.5rem, 7vw, 4rem)",
              lineHeight: 1.16,
            }}
          >
            How the studio works
          </h1>
          <p className="mx-auto mt-5 max-w-lg text-[18px] leading-[1.44] text-white/70">
            Open a project. Generate a first arrangement or build by hand.
            Export WAV, stems, or MIDI.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <StorePill href="/download" onDark>
              Download
            </StorePill>
            <StoreGhost href="/pricing" onDark>
              Pricing
            </StoreGhost>
          </div>
        </div>
      </section>

      <section className="bg-black px-4 pb-16 md:px-8 md:pb-24">
        <div className="mx-auto max-w-[1440px]">
          <Shot
            src="/product/arrangement.png"
            alt="Melodex arrangement with copilot after generating a lo-fi beat"
            width={2940}
            height={1809}
            priority
          />
        </div>
      </section>

      <section className="bg-[#f2f0e6] px-4 py-16 md:px-8 md:py-20">
        <div className="mx-auto grid max-w-[1440px] items-center gap-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-16">
          <Copy
            tone="light"
            kicker="Projects"
            title="Tempo, key, and length before you open anything."
            body="Each row already shows BPM, key, and bar count. New starts a blank session. Open loads one from disk."
          />
          <Shot
            src="/product/projects.png"
            alt="Projects window"
            width={2940}
            height={1912}
            className="aspect-[4/3] shadow-[0_12px_28px_rgba(0,0,0,0.2),0_2px_4px_rgba(0,0,0,0.1)]"
          />
        </div>
      </section>

      <section className="bg-[#181a1b] px-4 py-16 md:px-8 md:py-20">
        <div className="mx-auto max-w-[1440px]">
          <Copy
            tone="dark"
            kicker="Empty session"
            title="Generate a first pass, or add a track yourself."
            body="Transport is live immediately — play, record, tap, Link. Piano roll, score, and step sequencer wait until you select a clip. Copilot is a panel. Close it if you don’t want it."
          />
          <Shot
            src="/product/empty-studio.png"
            alt="Empty Melodex session"
            width={2940}
            height={1912}
            className="mt-10 aspect-[4/3] md:aspect-[16/9]"
          />
        </div>
      </section>

      <section className="bg-[#f1f4f7] px-4 py-16 md:px-8 md:py-20">
        <div className="mx-auto grid max-w-[1440px] items-center gap-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-16">
          <Shot
            src="/product/copilot.png"
            alt="Copilot writing into the session"
            width={2940}
            height={1809}
            className="aspect-[4/3] shadow-[0_12px_28px_rgba(0,0,0,0.2),0_2px_4px_rgba(0,0,0,0.1)] lg:order-1"
          />
          <Copy
            tone="light"
            kicker="Copilot"
            title="Type like you’re in the room. It writes into the timeline."
            body="“Chill lo-fi beat.” Slash for skills, @ for context. Drop a MIDI clip on the composer if the next request should follow a groove. You get a project diff when it’s done — mute the Rhodes, fix the kick in the roll."
          />
        </div>
      </section>

      <section className="bg-black px-4 py-16 md:px-8 md:py-20">
        <div className="mx-auto max-w-[1440px]">
          <Copy
            tone="dark"
            kicker="Arrangement"
            title="What it built is still a session."
            body="VinylKit, sub, tape bass, Rhodes, strings, FX. Intro through outro on the ruler. Mute, solo, volume on every lane. Search the picker if you want a different kit."
          />
          <div className="mt-10 grid gap-6 md:grid-cols-2">
            <Shot
              src="/product/instrument-picker.png"
              alt="Instrument picker"
              width={2940}
              height={1806}
              className="aspect-[4/3]"
            />
            <Shot
              src="/product/piano-roll.png"
              alt="Piano roll"
              width={2940}
              height={1813}
              className="aspect-[4/3]"
            />
          </div>
          <p className="mt-6 max-w-xl text-[18px] leading-[1.44] text-white/70">
            Double-click a clip for the piano roll. Score and step sequencer
            are the other tabs. Snap is optional. Scale lock follows the
            project key.
          </p>
        </div>
      </section>

      <section className="bg-[#f2f0e6] px-4 py-16 md:px-8 md:py-20">
        <div className="mx-auto max-w-[1440px]">
          <Copy
            tone="light"
            kicker="Library"
            title="Instruments and MIDI you didn’t just generate."
            body="Categories with counts. Clips tagged by part, length, and tempo. Drag to the timeline, or onto the copilot as context."
          />
          <div className="mt-10 grid gap-6 md:grid-cols-2">
            <Shot
              src="/product/library-instruments.png"
              alt="Instrument library"
              width={2940}
              height={1817}
              className="aspect-[4/3] shadow-[0_12px_28px_rgba(0,0,0,0.2),0_2px_4px_rgba(0,0,0,0.1)]"
            />
            <Shot
              src="/product/library-midi.png"
              alt="MIDI clip library"
              width={2940}
              height={1810}
              className="aspect-[4/3] shadow-[0_12px_28px_rgba(0,0,0,0.2),0_2px_4px_rgba(0,0,0,0.1)]"
            />
          </div>
        </div>
      </section>

      <section className="bg-[#181a1b] px-4 py-16 md:px-8 md:py-20">
        <div className="mx-auto grid max-w-[1440px] items-center gap-10 lg:grid-cols-2 lg:gap-16">
          <Copy
            tone="dark"
            kicker="Export"
            title="Stems, a mix, or MIDI. Standard files."
            body="WAV 24-bit. Loudness can target streaming (~14 LUFS). MIDI writes one file per track plus a combined file. Settings cover appearance, audio, MIDI, AI, and shortcuts — reset layout doesn’t wipe snap."
          />
          <Shot
            src="/product/export.png"
            alt="Export dialog"
            width={2940}
            height={1912}
            className="aspect-[4/3]"
          />
        </div>
      </section>

      <section className="bg-[#f1f4f7] px-6 py-20 text-center md:px-10 md:py-28">
        <h2
          className="mx-auto max-w-3xl font-medium tracking-tight text-[#1c2b33]"
          style={{ fontSize: "clamp(2rem, 4.5vw, 3rem)", lineHeight: 1.2 }}
        >
          Download Melodex Studio
        </h2>
        <p className="mx-auto mt-4 max-w-md text-[18px] leading-[1.44] text-[#5d6c7b]">
          macOS, Windows, and Linux. Finish here, or take the stems into
          whatever you already use.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <StorePill href="/download">Download</StorePill>
          <StoreGhost href="/pricing">Pricing</StoreGhost>
        </div>
      </section>
    </article>
  );
}
