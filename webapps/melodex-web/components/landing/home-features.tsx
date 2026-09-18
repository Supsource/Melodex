import type { ReactNode } from "react";

import {
  ProductShot,
  ProductTray,
} from "@/components/landing/product-frame";
import { Reveal } from "@/components/landing/reveal";
import { TextLink } from "@/components/landing/store";
import { cn } from "@/lib/utils";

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
      <h2
        className="mdx-display text-mdx-ink"
        style={{ fontSize: "clamp(1.7rem, 2.8vw, 2.15rem)", lineHeight: 1.15 }}
      >
        {title}
      </h2>
      <p className="mt-3 text-[15px] leading-relaxed text-mdx-muted">{body}</p>
      <TextLink href={href} className="mt-5">
        {linkLabel}
      </TextLink>
    </div>
  );
}

function FeatureRow({
  reverse,
  copy,
  visual,
}: {
  reverse?: boolean;
  copy: ReactNode;
  visual: ReactNode;
}) {
  return (
    <section className="px-5 py-14 md:px-8 md:py-20">
      <div
        className={cn(
          "mx-auto grid max-w-[1180px] items-center gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16",
          reverse && "lg:grid-cols-[1.1fr_0.9fr]"
        )}
      >
        <Reveal className={reverse ? "lg:order-2" : undefined}>{copy}</Reveal>
        <Reveal delay={0.06} className={reverse ? "lg:order-1" : undefined}>
          {visual}
        </Reveal>
      </div>
    </section>
  );
}

export function HomeFeatures() {
  return (
    <>
      <FeatureRow
        copy={
          <FeatureCopy
            title="Prompts turn into sessions"
            body="Describe a song and get drums, bass, chords, and melody on a real timeline — not a dead MP3."
            href="/product/desktop"
            linkLabel="See the editable studio"
          />
        }
        visual={
          <ProductTray>
            <ProductShot
              src="/marketing/features/prompts-to-sessions.png"
              alt="A prompt unfolding into drums, bass, chords, and melody on an editable timeline"
              imageClassName="aspect-[16/10] object-cover"
            />
          </ProductTray>
        }
      />

      <FeatureRow
        reverse
        copy={
          <FeatureCopy
            title="Works on the session, not a file"
            body="Copilot writes into tracks you can mute, swap, and rewrite. Every pass stays aware of tempo, key, and the parts around it."
            href="/product/copilot"
            linkLabel="Learn about Copilot"
          />
        }
        visual={
          <ProductTray>
            <ProductShot
              src="/marketing/features/session-not-file.png"
              alt="A targeted chorus edit inside a structured multitrack session"
              imageClassName="aspect-[16/10] object-cover"
            />
          </ProductTray>
        }
      />

      <section className="px-5 py-14 md:px-8 md:py-20">
        <div className="mx-auto grid max-w-[1180px] items-center gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
          <Reveal>
            <FeatureCopy
              title="In every DAW, at every step"
              body="Bounce a mix, stems, or MIDI and open it in Ableton, Logic, FL Studio, Cubase, or Pro Tools."
              href="/product/export"
              linkLabel="See export options"
            />
          </Reveal>
          <Reveal delay={0.06}>
            <ProductTray>
              <ProductShot
                src="/marketing/features/every-daw.png"
                alt="One music session flowing into a stereo mix, stems, MIDI, and other production workspaces"
                imageClassName="aspect-[16/10] object-cover"
              />
            </ProductTray>
          </Reveal>
        </div>
      </section>

      <section className="px-5 py-14 md:px-8 md:py-20">
        <div className="mx-auto grid max-w-[1180px] items-center gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16">
          <Reveal>
            <ProductTray>
              <ProductShot
                src="/marketing/features/iterate-in-words.png"
                alt="Successive targeted revisions of the same musical arrangement"
                className="w-full"
                imageClassName="aspect-[16/10] object-cover"
              />
            </ProductTray>
          </Reveal>
          <Reveal delay={0.06}>
            <FeatureCopy
              title="Keep iterating in words"
              body="Ask for a second verse, a drier kit, or a longer outro without starting over. Copilot changes the session in place."
              href="/product/edit"
              linkLabel="See how editing works"
            />
          </Reveal>
        </div>
      </section>
    </>
  );
}
