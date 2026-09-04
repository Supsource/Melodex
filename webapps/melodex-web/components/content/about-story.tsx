import Image from "next/image";
import Link from "next/link";

import { DocumentProse } from "@/components/content/document-prose";
import { StoreGhost, StorePill } from "@/components/landing/store";

export function AboutStory({
  title,
  subtitle,
  body,
}: {
  title: string;
  subtitle?: string | null;
  body: string;
}) {
  return (
    <main className="flex-1">
      <section className="bg-black px-6 pb-8 pt-32 text-center md:px-10 md:pb-10 md:pt-40">
        <div className="mx-auto max-w-[720px]">
          <p className="text-[14px] font-medium tracking-[-0.14px] text-white/55">
            About
          </p>
          <h1
            className="mt-3 font-medium tracking-tight text-white"
            style={{
              fontSize: "clamp(2.5rem, 7vw, 4rem)",
              lineHeight: 1.16,
            }}
          >
            {title.replace(/^About\s+/i, "")}
          </h1>
          {subtitle ? (
            <p className="mx-auto mt-5 max-w-lg text-[18px] leading-[1.44] text-white/70">
              {subtitle}
            </p>
          ) : null}
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <StorePill href="/product" onDark>
              See the studio
            </StorePill>
            <StoreGhost href="/download" onDark>
              Download
            </StoreGhost>
          </div>
        </div>
      </section>

      <section className="bg-black px-4 pb-16 md:px-8 md:pb-24">
        <div className="mx-auto max-w-[1440px] overflow-hidden rounded-[24px] bg-black ring-1 ring-white/12">
          <Image
            src="/product/arrangement.png"
            alt="Melodex Studio"
            width={2940}
            height={1809}
            className="h-auto w-full object-contain"
            sizes="(min-width: 1440px) 1440px, 100vw"
            priority
          />
        </div>
      </section>

      <section className="bg-[#f2f0e6] px-6 py-16 md:px-10 md:py-24">
        <div className="mx-auto max-w-3xl">
          <DocumentProse content={body} />
        </div>
      </section>

      <section className="bg-black px-6 py-20 text-center md:px-10 md:py-28">
        <h2
          className="font-medium tracking-tight text-white"
          style={{ fontSize: "clamp(1.75rem, 4vw, 3rem)", lineHeight: 1.2 }}
        >
          The door is open.
        </h2>
        <p className="mx-auto mt-4 max-w-md text-[18px] leading-[1.44] text-white/70">
          Come make music.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <StorePill href="/download" onDark>
            Download
          </StorePill>
          <Link
            href="/blog"
            className="inline-flex h-11 items-center rounded-full border-2 border-white/20 px-[22px] text-[14px] text-white hover:bg-white/10"
          >
            Read stories
          </Link>
        </div>
      </section>
    </main>
  );
}
