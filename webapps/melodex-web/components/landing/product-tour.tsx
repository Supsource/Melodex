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
            Start with words. Finish with music.
          </h1>
          <p className="mx-auto mt-5 max-w-lg text-[18px] leading-[1.44] text-white/70">
            Describe what you want to hear. Get a real session back with
            tracks and notes you can change. Export stems or MIDI when it
            sounds like you.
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
            title="Skip the blank stare."
            body="Every project shows tempo, key, and length before you open it. Start fresh when you want to build by hand, or pick up where you left off. You always know what you're walking into."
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
            title="Empty doesn't mean stuck."
            body="Hit play right away, tap a tempo, or just type what you want and let Copilot lay down a first draft. Rather play it yourself? Add a track and go. Piano roll, score, and step sequencer show up when you pick a clip. Copilot lives in its panel. Close it if you want quiet."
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
            title="Say it like you'd tell a friend."
            body="Type “chill lo-fi beat” and you get tracks, not a chat reply. Use slash for skills, @ to point at something specific. Drop a MIDI clip on it if you want the next part to follow your groove. When it's done you see what changed, so you can keep it, mute the Rhodes, or fix the kick yourself."
          />
        </div>
      </section>

      <section className="bg-black px-4 py-16 md:px-8 md:py-20">
        <div className="mx-auto max-w-[1440px]">
          <Copy
            tone="dark"
            kicker="Arrangement"
            title="It's still your session after AI touches it."
            body="Drums, bass, keys, strings, laid out intro to outro on the ruler. Mute, solo, and balance things like normal. Don't like the kit? Search the picker and swap it. It's all notes you can move."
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
            Double-click any clip for the piano roll. Score and step
            sequencer are right there too. Snap when you want it tight, off
            when you don’t. Scale lock just follows your key.
          </p>
        </div>
      </section>

      <section className="bg-[#f2f0e6] px-4 py-16 md:px-8 md:py-20">
        <div className="mx-auto max-w-[1440px]">
          <Copy
            tone="light"
            kicker="Library"
            title="Sounds and MIDI worth keeping."
            body="Instruments and clips tagged by part, length, and tempo so you can actually find them. Drag one to the timeline to use it, or drop it on Copilot to say “more like this.”"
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
            title="Take it with you. No lock-in."
            body="Bounce a 24-bit WAV to share, print stems to mix somewhere else, or grab MIDI with one file per track and open it in Ableton, Logic, or FL. Loudness can aim for streaming if you want. Settings stay boring on purpose."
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
          Mac and Windows. Finish in Melodex, or take the stems to the DAW
          you already live in.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <StorePill href="/download">Download</StorePill>
          <StoreGhost href="/pricing">Pricing</StoreGhost>
        </div>
      </section>
    </article>
  );
}
