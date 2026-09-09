import { PageHero } from "@/components/landing/page-hero";
import { ProductShot } from "@/components/landing/product-frame";
import { StoreGhost, StorePill } from "@/components/landing/store";
import { cn } from "@/lib/utils";

function Copy({
  kicker,
  title,
  body,
}: {
  kicker?: string;
  title: string;
  body: string;
}) {
  return (
    <div className="max-w-md">
      {kicker ? <p className="mdx-kicker">{kicker}</p> : null}
      <h2
        className={cn(
          "mdx-display text-mdx-ink",
          kicker && "mt-3"
        )}
        style={{ fontSize: "clamp(1.7rem, 3.2vw, 2.4rem)", lineHeight: 1.2 }}
      >
        {title}
      </h2>
      <p className="mt-3 text-[15px] leading-relaxed text-mdx-muted">{body}</p>
    </div>
  );
}

export function ProductTour() {
  return (
    <article className="bg-mdx-canvas">
      <PageHero
        title="Start with words. Finish with music."
        description="Describe what you want to hear. Get a real session back with tracks and notes you can change. Export stems or MIDI when it sounds like you."
        actions={
          <>
            <StorePill href="/download">Download</StorePill>
            <StoreGhost href="/pricing">Pricing</StoreGhost>
          </>
        }
      />

      <section className="px-5 pb-16 md:px-6 md:pb-24">
        <div className="mx-auto max-w-[1120px]">
          <ProductShot
            src="/product/arrangement.png"
            alt="Melodex arrangement with copilot after generating a lo-fi beat"
            priority
            className="shadow-mdx-hero"
          />
        </div>
      </section>

      <section className="px-5 py-16 md:px-6 md:py-24">
        <div className="mx-auto grid max-w-[1120px] items-center gap-10 lg:grid-cols-2 lg:gap-16">
          <Copy
            kicker="Projects"
            title="Skip the blank stare."
            body="Every project shows tempo, key, and length before you open it. Start fresh when you want to build by hand, or pick up where you left off."
          />
          <ProductShot
            src="/product/projects.png"
            alt="Projects window"
          />
        </div>
      </section>

      <section className="px-5 py-16 md:px-6 md:py-24">
        <div className="mx-auto max-w-[1120px]">
          <Copy
            kicker="Empty session"
            title="Empty doesn't mean stuck."
            body="Hit play, tap a tempo, or type what you want and let Copilot lay down a first draft. Piano roll, score, and step sequencer show up when you pick a clip."
          />
          <ProductShot
            src="/product/empty-studio.png"
            alt="Empty Melodex session"
            className="mt-10"
          />
        </div>
      </section>

      <section className="px-5 py-16 md:px-6 md:py-24">
        <div className="mx-auto grid max-w-[1120px] items-center gap-10 lg:grid-cols-2 lg:gap-16">
          <ProductShot
            src="/product/copilot.png"
            alt="Copilot writing into the session"
          />
          <Copy
            kicker="Copilot"
            title="Say it like you'd tell a friend."
            body="Type “chill lo-fi beat” and you get tracks, not a chat reply. When it's done you see what changed, so you can keep it, mute the Rhodes, or fix the kick yourself."
          />
        </div>
      </section>

      <section className="px-5 py-16 md:px-6 md:py-24">
        <div className="mx-auto max-w-[1120px]">
          <Copy
            kicker="Arrangement"
            title="It's still your session after AI touches it."
            body="Drums, bass, keys, strings, laid out intro to outro. Mute, solo, and balance things like normal. Don't like the kit? Search the picker and swap it."
          />
          <div className="mt-10 grid gap-4 md:grid-cols-2">
            <ProductShot
              src="/product/instrument-picker.png"
              alt="Instrument picker"
            />
            <ProductShot
              src="/product/piano-roll.png"
              alt="Piano roll"
            />
          </div>
        </div>
      </section>

      <section className="px-5 py-16 md:px-6 md:py-24">
        <div className="mx-auto max-w-[1120px]">
          <Copy
            kicker="Library"
            title="Sounds and MIDI worth keeping."
            body="Instruments and clips tagged by part, length, and tempo so you can actually find them. Drag one to the timeline, or drop it on Copilot."
          />
          <div className="mt-10 grid gap-4 md:grid-cols-2">
            <ProductShot
              src="/product/library-instruments.png"
              alt="Instrument library"
            />
            <ProductShot
              src="/product/library-midi.png"
              alt="MIDI clip library"
            />
          </div>
        </div>
      </section>

      <section className="px-5 py-16 md:px-6 md:py-24">
        <div className="mx-auto grid max-w-[1120px] items-center gap-10 lg:grid-cols-2 lg:gap-16">
          <Copy
            kicker="Export"
            title="Take it with you. No lock-in."
            body="Bounce a 24-bit WAV to share, print stems to mix somewhere else, or grab MIDI with one file per track and open it in Ableton, Logic, or FL."
          />
          <ProductShot
            src="/product/export.png"
            alt="Export dialog"
          />
        </div>
      </section>

      <section className="px-5 py-20 md:px-6 md:py-28">
        <div className="mx-auto max-w-[1120px]">
          <h2
            className="mdx-display max-w-2xl text-mdx-ink"
            style={{ fontSize: "clamp(2rem, 4.5vw, 3.2rem)" }}
          >
            Download Melodex Studio
          </h2>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-mdx-muted">
            Mac and Windows. Finish in Melodex, or take the stems to the DAW you
            already live in.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <StorePill href="/download">Download</StorePill>
            <StoreGhost href="/pricing">Pricing</StoreGhost>
          </div>
        </div>
      </section>
    </article>
  );
}
