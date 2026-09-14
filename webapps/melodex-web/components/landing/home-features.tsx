import type { ReactNode } from "react";

import {
  ProductShot,
  ProductStage,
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
    <div className="max-w-[360px]">
      <h2
        className="mdx-display text-mdx-ink"
        style={{ fontSize: "clamp(1.65rem, 2.6vw, 2rem)", lineHeight: 1.2 }}
      >
        {title}
      </h2>
      <p className="mt-3 text-[13px] leading-[1.55] text-mdx-muted">{body}</p>
      <TextLink href={href} className="mt-4">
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
    <section className="bg-mdx-canvas px-5 py-16 md:px-8 md:py-24">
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
            href="/product"
            linkLabel="Learn about the studio"
          />
        }
        visual={
          <ProductTray>
            <ProductShot
              src="/product/copilot.png"
              alt="Copilot generating a first arrangement"
              imageClassName="aspect-[16/10] object-top"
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
            href="/product"
            linkLabel="Learn about Copilot"
          />
        }
        visual={
          <ProductTray>
            <ProductShot
              src="/product/arrangement.png"
              alt="Editable arrangement after generation"
              imageClassName="aspect-[16/10] object-top"
            />
          </ProductTray>
        }
      />

      <section className="bg-mdx-canvas px-5 py-16 md:px-8 md:py-24">
        <div className="mx-auto grid max-w-[1180px] items-center gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
          <Reveal>
            <FeatureCopy
              title="In every DAW, at every step"
              body="Bounce a mix, stems, or MIDI and open it in Ableton, Logic, FL Studio, Cubase, or Pro Tools."
              href="/download"
              linkLabel="Download Melodex"
            />
            <div className="mt-6 flex max-w-md items-center justify-between rounded-full bg-[#3a3934] px-4 py-2.5 font-mono text-[12px] text-[#f7f7f4]">
              <span className="truncate">melodex export --stems --midi</span>
              <span className="ml-3 shrink-0 text-[11px] text-white/45">copy</span>
            </div>
          </Reveal>
          <Reveal delay={0.06}>
            <ProductStage atmosphere="mist" contentClassName="p-2 sm:p-3 md:p-4">
              <div className="relative pb-8">
                <ProductShot
                  src="/product/export.png"
                  alt="Export stems and MIDI from Melodex"
                  className="w-full"
                  imageClassName="aspect-[16/11] object-center"
                />
                <ProductShot
                  src="/product/projects.png"
                  alt="Projects window"
                  className="absolute bottom-0 right-0 w-[56%]"
                  imageClassName="aspect-[16/11] object-top"
                />
              </div>
            </ProductStage>
          </Reveal>
        </div>
      </section>

      <section className="bg-mdx-canvas px-5 py-16 md:px-8 md:py-24">
        <div className="mx-auto grid max-w-[1180px] items-center gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16">
          <Reveal>
            <ProductStage atmosphere="dusk" contentClassName="p-2 sm:p-3 md:p-4">
              <ProductShot
                src="/product/instrument-picker.png"
                alt="Instrument picker and piano roll"
                className="w-full"
                imageClassName="aspect-[16/10] object-top"
              />
            </ProductStage>
          </Reveal>
          <Reveal delay={0.06}>
            <FeatureCopy
              title="Keep iterating in words"
              body="Ask for a second verse, a drier kit, or a longer outro without starting over. Copilot changes the session in place."
              href="/product"
              linkLabel="See how it works"
            />
          </Reveal>
        </div>
      </section>
    </>
  );
}
