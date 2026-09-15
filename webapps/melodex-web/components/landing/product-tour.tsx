import type { ReactNode } from "react";
import Link from "next/link";

import { CopilotDemo } from "@/components/landing/copilot-demo";
import {
  ComposerBar,
  DebugListen,
  LibrarySearch,
  ParallelPasses,
  PlanQuestions,
  SessionCheckpoints,
  WorkspaceBoard,
} from "@/components/landing/product-demos";
import { ProductHero } from "@/components/landing/product-hero";
import {
  ProductShot,
  ProductStage,
} from "@/components/landing/product-frame";
import { Reveal } from "@/components/landing/reveal";
import { StoreGhost, StorePill, TextLink } from "@/components/landing/store";
import type { ChangelogEntry } from "@/components/ui/changelog-1";
import type { BlogPostMeta } from "@/lib/blogs/types";

function SectionIntro({
  title,
  subtitle,
}: {
  title: string;
  subtitle: string;
}) {
  return (
    <div className="mx-auto max-w-[1180px] px-5 pt-24 md:px-8 md:pt-32">
      <Reveal>
        <h2
          className="mdx-display max-w-[18ch] text-mdx-ink"
          style={{
            fontSize: "clamp(2.4rem, 5.4vw, 4.25rem)",
            lineHeight: 1.05,
            letterSpacing: "-0.04em",
          }}
        >
          {title}
        </h2>
        <p className="mt-4 max-w-lg text-[16px] leading-relaxed text-mdx-muted md:text-[17px]">
          {subtitle}
        </p>
      </Reveal>
    </div>
  );
}

function FeatureCopy({
  title,
  body,
  href,
  linkLabel,
}: {
  title: string;
  body: string;
  href: string;
  linkLabel: string;
}) {
  return (
    <div className="max-w-[380px]">
      <h3
        className="mdx-display text-mdx-ink"
        style={{
          fontSize: "clamp(1.7rem, 2.8vw, 2.15rem)",
          lineHeight: 1.15,
          letterSpacing: "-0.03em",
        }}
      >
        {title}
      </h3>
      <p className="mt-3 text-[15px] leading-relaxed text-mdx-muted">{body}</p>
      <TextLink href={href} className="mt-5">
        {linkLabel}
      </TextLink>
    </div>
  );
}

function FeatureRow({
  id,
  copy,
  visual,
}: {
  id?: string;
  copy: ReactNode;
  visual: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-28 px-5 py-14 md:px-8 md:py-20">
      <div className="mx-auto grid max-w-[1180px] items-center gap-10 lg:grid-cols-[minmax(280px,0.42fr)_minmax(0,1fr)] lg:gap-16">
        <Reveal>{copy}</Reveal>
        <Reveal delay={0.05}>{visual}</Reveal>
      </div>
    </section>
  );
}

function DemoStage({
  atmosphere = "mist",
  children,
}: {
  atmosphere?: "mist" | "dusk";
  children: ReactNode;
}) {
  return (
    <ProductStage
      atmosphere={atmosphere}
      className="min-h-[280px]"
      contentClassName="p-2 sm:p-3 md:p-4"
    >
      {children}
    </ProductStage>
  );
}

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

export function ProductTour({
  changelog = [],
  posts = [],
}: {
  changelog?: ChangelogEntry[];
  posts?: BlogPostMeta[];
}) {
  return (
    <article className="bg-mdx-canvas">
      <ProductHero />

      <SectionIntro
        title="Everywhere you work"
        subtitle="One studio across every surface."
      />

      <FeatureRow
        copy={
          <FeatureCopy
            title="Desktop"
            body="Manual to agentic production, in one familiar studio."
            href="/download"
            linkLabel="Download"
          />
        }
        visual={
          <DemoStage>
            <div className="relative">
              <ProductShot
                src="/product/arrangement.png"
                alt="Melodex desktop studio"
                imageClassName="aspect-[16/10] object-top"
              />
              <div className="pointer-events-none absolute inset-x-4 bottom-4 hidden md:block lg:inset-x-8">
                <ComposerBar />
              </div>
            </div>
          </DemoStage>
        }
      />

      <FeatureRow
        id="copilot"
        copy={
          <FeatureCopy
            title="Copilot"
            body="Run an agent in the session. Type what you want and it writes into tracks you can still edit."
            href="/download"
            linkLabel="Try Copilot"
          />
        }
        visual={
          <DemoStage atmosphere="dusk">
            <CopilotDemo />
          </DemoStage>
        }
      />

      <FeatureRow
        copy={
          <FeatureCopy
            title="Export"
            body="Finish here, or take stems and MIDI into Ableton, Logic, FL Studio, and the rest."
            href="/download"
            linkLabel="See export"
          />
        }
        visual={
          <DemoStage>
            <ProductShot
              src="/product/export.png"
              alt="Export stems and MIDI from Melodex"
              imageClassName="aspect-[16/10] object-center"
            />
          </DemoStage>
        }
      />

      <FeatureRow
        copy={
          <FeatureCopy
            title="Web workspace"
            body="Open projects from the browser. Start a session on your phone’s idea, finish it on the desktop."
            href="/app"
            linkLabel="Open in browser"
          />
        }
        visual={
          <DemoStage atmosphere="dusk">
            <WorkspaceBoard />
          </DemoStage>
        }
      />

      <SectionIntro
        title="Understands your project, no matter the size"
        subtitle="Melodex learns the session before it writes a single note."
      />

      <FeatureRow
        copy={
          <FeatureCopy
            title="Tansen and Copilot"
            body="Generation and edits can run as parallel passes, each using the model that fits the part."
            href="/blog/tansen"
            linkLabel="Learn more"
          />
        }
        visual={
          <DemoStage>
            <ParallelPasses />
          </DemoStage>
        }
      />

      <FeatureRow
        copy={
          <FeatureCopy
            title="Studio preferences"
            body="Teach Melodex your defaults — key, tempo feel, how loud the kick sits — and it keeps them."
            href="/product"
            linkLabel="Learn more"
          />
        }
        visual={
          <DemoStage atmosphere="dusk">
            <ProductShot
              src="/product/settings.png"
              alt="Melodex studio settings"
              imageClassName="aspect-[16/10] object-top"
            />
          </DemoStage>
        }
      />

      <FeatureRow
        copy={
          <FeatureCopy
            title="Fast library search"
            body="Instruments and MIDI tagged by part, length, and tempo. Find a Rhodes in milliseconds, then drop it on the timeline."
            href="/product"
            linkLabel="Learn more"
          />
        }
        visual={
          <DemoStage>
            <LibrarySearch />
          </DemoStage>
        }
      />

      <SectionIntro
        title="Spans the full production lifecycle"
        subtitle="Melodex supports every phase from first sentence to bounce."
      />

      <FeatureRow
        copy={
          <FeatureCopy
            title="Plan"
            body="For bigger ideas, Copilot asks a couple of questions, builds a plan, then writes in the background."
            href="/download"
            linkLabel="Learn more"
          />
        }
        visual={
          <DemoStage>
            <PlanQuestions />
          </DemoStage>
        }
      />

      <FeatureRow
        copy={
          <FeatureCopy
            title="Edit"
            body="Select a clip and rewrite, resize, or move it. Piano roll, arrangement, and mixer stay the source of truth."
            href="/download"
            linkLabel="Learn more"
          />
        }
        visual={
          <DemoStage atmosphere="dusk">
            <ProductShot
              src="/product/piano-roll.png"
              alt="Piano roll editing in Melodex"
              imageClassName="aspect-[16/10] object-top"
            />
          </DemoStage>
        }
      />

      <FeatureRow
        copy={
          <FeatureCopy
            title="Listen"
            body="Mute, solo, and swap until the problem is obvious. Copilot can instrument the session and point at the clash."
            href="/download"
            linkLabel="Learn more"
          />
        }
        visual={
          <DemoStage>
            <DebugListen />
          </DemoStage>
        }
      />

      <SectionIntro
        title="Equipped to do real production"
        subtitle="Melodex edits tracks, runs exports, searches the library, and more."
      />

      <FeatureRow
        copy={
          <FeatureCopy
            title="Arrangement"
            body="Drums, bass, keys, strings — intro to outro. Mute, solo, and balance like a normal DAW."
            href="/download"
            linkLabel="Learn more"
          />
        }
        visual={
          <DemoStage>
            <ProductShot
              src="/product/empty-studio.png"
              alt="Empty Melodex session ready to write"
              imageClassName="aspect-[16/10] object-top"
            />
          </DemoStage>
        }
      />

      <FeatureRow
        copy={
          <FeatureCopy
            title="Add context"
            body="Point Copilot at a clip, a MIDI loop, or a reference. It writes against what you highlighted."
            href="/download"
            linkLabel="Learn more"
          />
        }
        visual={
          <DemoStage atmosphere="dusk">
            <ProductShot
              src="/product/copilot.png"
              alt="Copilot with session context"
              imageClassName="aspect-[16/10] object-top"
            />
          </DemoStage>
        }
      />

      <FeatureRow
        copy={
          <FeatureCopy
            title="Checkpoints"
            body="See how the session evolved, and roll back to a previous draft anytime."
            href="/download"
            linkLabel="Learn more"
          />
        }
        visual={
          <DemoStage>
            <SessionCheckpoints />
          </DemoStage>
        }
      />

      <SectionIntro
        title="Extend with sounds and knowledge"
        subtitle="Give Melodex your library, then add more instruments, clips, and templates."
      />

      <FeatureRow
        copy={
          <FeatureCopy
            title="Instruments"
            body="Browse and load the palette. Swap a kit or a Rhodes without rebuilding the song."
            href="/download"
            linkLabel="Learn more"
          />
        }
        visual={
          <DemoStage>
            <ProductShot
              src="/product/library-instruments.png"
              alt="Instrument library"
              imageClassName="aspect-[16/10] object-top"
            />
          </DemoStage>
        }
      />

      <FeatureRow
        copy={
          <FeatureCopy
            title="MIDI clips"
            body="Drop a phrase onto the timeline, or onto Copilot, and keep going from there."
            href="/download"
            linkLabel="Learn more"
          />
        }
        visual={
          <DemoStage atmosphere="dusk">
            <ProductShot
              src="/product/library-midi.png"
              alt="MIDI clip library"
              imageClassName="aspect-[16/10] object-top"
            />
          </DemoStage>
        }
      />

      <FeatureRow
        copy={
          <FeatureCopy
            title="Templates"
            body="Start from a session that already knows the shape — then let Copilot fill the parts."
            href="/download"
            linkLabel="Learn more"
          />
        }
        visual={
          <DemoStage>
            <ProductShot
              src="/product/projects.png"
              alt="Melodex projects and templates"
              imageClassName="aspect-[16/10] object-top"
            />
          </DemoStage>
        }
      />

      <section className="px-5 py-24 md:px-8 md:py-32">
        <div className="mx-auto max-w-[1180px]">
          <Reveal>
            <h2
              className="mdx-display text-center text-mdx-ink"
              style={{
                fontSize: "clamp(2.2rem, 5vw, 3.6rem)",
                letterSpacing: "-0.04em",
              }}
            >
              Trusted by people who finish songs
            </h2>
          </Reveal>
          <div className="mt-14 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {quotes.map((quote, index) => (
              <Reveal key={quote.name} delay={index * 0.03}>
                <figure className="flex h-full flex-col rounded-[4px] bg-mdx-surface p-5">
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

      <section className="px-5 pb-8 md:px-8">
        <div className="mx-auto grid max-w-[1180px] gap-16 lg:grid-cols-2 lg:gap-24">
          <Reveal>
            <h2
              className="mdx-display text-mdx-ink"
              style={{ fontSize: "clamp(1.8rem, 3vw, 2.4rem)" }}
            >
              Recent highlights
            </h2>
            <ul className="mt-8 divide-y divide-mdx-hairline border-y border-mdx-hairline">
              {posts.slice(0, 3).map((post) => (
                <li key={post.slug}>
                  <Link
                    href={`/blog/${post.slug}`}
                    className="flex flex-col gap-1 py-4 transition-opacity hover:opacity-70"
                  >
                    <span className="text-[15px] text-mdx-ink">{post.title}</span>
                    <span className="text-[13px] text-mdx-muted">
                      {post.excerpt}
                    </span>
                    <span className="text-[12px] text-mdx-muted">
                      {post.category}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <TextLink href="/blog" className="mt-5">
              View more posts
            </TextLink>
          </Reveal>

          <Reveal delay={0.05}>
            <h2
              className="mdx-display text-mdx-ink"
              style={{ fontSize: "clamp(1.8rem, 3vw, 2.4rem)" }}
            >
              Changelog
            </h2>
            <ul className="mt-8 divide-y divide-mdx-hairline border-y border-mdx-hairline">
              {changelog.slice(0, 4).map((entry) => (
                <li key={`${entry.version}-${entry.title}`}>
                  <Link
                    href="/changelogs"
                    className="flex items-baseline justify-between gap-6 py-3.5 text-[14px] transition-opacity hover:opacity-70"
                  >
                    <span className="shrink-0 text-mdx-muted">
                      {entry.date || entry.version}
                    </span>
                    <span className="flex-1 text-right text-mdx-ink">
                      {entry.title}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <TextLink href="/changelogs" className="mt-5">
              See what&apos;s new in Melodex
            </TextLink>
          </Reveal>
        </div>
      </section>

      <section className="px-5 py-24 md:px-8 md:py-32">
        <div className="mx-auto max-w-[1180px]">
          <Reveal>
            <h2
              className="mdx-display text-mdx-ink"
              style={{
                fontSize: "clamp(2.8rem, 7vw, 5rem)",
                letterSpacing: "-0.045em",
                lineHeight: 1,
              }}
            >
              Try Melodex now.
            </h2>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <StorePill href="/download" className="h-11 px-5 text-[15px]">
                Download
              </StorePill>
              <StoreGhost href="/pricing" className="h-11 px-5 text-[15px]">
                See pricing →
              </StoreGhost>
            </div>
          </Reveal>
        </div>
      </section>
    </article>
  );
}
