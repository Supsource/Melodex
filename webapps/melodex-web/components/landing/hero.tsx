"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { ArrowDown } from "lucide-react";

import { StoreGhost, StorePill } from "@/components/landing/store";

const HERO_POSTER = "/videos/hero-bg-poster.jpg";

function HeroVideoBackground() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [loadVideo, setLoadVideo] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setLoadVideo(true), 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!loadVideo) return;
    const video = videoRef.current;
    if (!video) return;
    void video.play().catch(() => {});
  }, [loadVideo]);

  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-cover bg-center"
        style={{ backgroundImage: `url(${HERO_POSTER})` }}
      />
      {loadVideo ? (
        <video
          ref={videoRef}
          aria-hidden
          autoPlay
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          loop
          muted
          playsInline
          poster={HERO_POSTER}
          preload="none"
        >
          <source src="/videos/hero-bg.webm" type="video/webm" />
          <source src="/videos/hero-bg.mp4" type="video/mp4" />
        </video>
      ) : null}
    </>
  );
}

export function Hero() {
  return (
    <section className="relative overflow-hidden bg-black">
      <div className="absolute inset-0">
        <HeroVideoBackground />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/55 via-black/70 to-black"
        />
      </div>

      <div className="relative z-10 mx-auto flex max-w-[1440px] flex-col items-center px-6 pt-28 text-center md:px-10 md:pt-36">
        <div className="max-w-[720px]">
          <h1
            className="font-medium tracking-tight text-white"
            style={{ fontSize: "clamp(2.75rem, 7vw, 4rem)", lineHeight: 1.16 }}
          >
            Melodex Studio
          </h1>
          <p className="mx-auto mt-5 max-w-lg text-[18px] leading-[1.44] text-white/70">
            Type what you want to hear. Get real tracks back, not a dead
            MP3. Then keep editing till it sounds like you.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <StorePill href="/download" onDark className="gap-1.5">
              Download
              <ArrowDown className="size-3.5" aria-hidden />
            </StorePill>
            <StoreGhost href="/product" onDark>
              See how it works
            </StoreGhost>
          </div>
        </div>

        <div className="mt-12 w-full pb-16 md:mt-16 md:pb-24">
          <div className="relative aspect-[2940/1809] w-full overflow-hidden rounded-[20px] bg-black shadow-[0_32px_80px_rgba(0,0,0,0.55)] ring-1 ring-white/12 md:rounded-[24px]">
            <Image
              src="/product/arrangement.png"
              alt="Melodex Studio arrangement, piano roll, and copilot"
              fill
              priority
              className="object-cover object-center"
              sizes="(min-width: 1440px) 1440px, 100vw"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
