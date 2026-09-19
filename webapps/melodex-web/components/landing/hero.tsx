"use client";

import { useEffect, useRef, useState } from "react";

import { DownloadCtas } from "@/components/landing/download-ctas";
// import { getPlaygroundLoginHref } from "@/lib/site-url";

export function Hero() {
  return (
    <section className="px-5 pt-28 md:px-8 md:pt-36">
      <div className="mx-auto max-w-[1180px]">
        <h1
          className="max-w-[18ch] font-serif text-mdx-ink"
          style={{
            fontSize: "clamp(2.8rem, 7vw, 5.4rem)",
            lineHeight: 1.02,
            letterSpacing: "-0.045em",
          }}
        >
          Melodex is your studio for turning ideas into music you can edit.
        </h1>
        {/* <p className="mt-6 max-w-2xl text-[17px] leading-relaxed text-mdx-muted md:text-[18px]">
          An AI-native desktop DAW for producers. Describe a direction, get a
          structured multitrack project, then edit the MIDI, arrangement,
          instruments, and mix.
        </p> */}
        <div className="mt-8">
          <DownloadCtas
            // secondaryHref={getPlaygroundLoginHref()}
            // secondaryLabel="Playground"
          />
        </div> 
      </div>

      <div className="mx-auto mt-12 max-w-[1400px] md:mt-16">
        <HeroDemo />
      </div>
    </section>
  );
}

function HeroDemo() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [loadVideo, setLoadVideo] = useState(false);

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (motion.matches) return;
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
    <div className="overflow-hidden rounded-[12px] bg-black shadow-mdx-hero ring-1 ring-black/10">
      <video
        ref={videoRef}
        className="block w-full"
        poster="/videos/hero-bg-poster.jpg"
        muted
        loop
        playsInline
        autoPlay={loadVideo}
        preload={loadVideo ? "metadata" : "none"}
        aria-label="Melodex Studio: generating a session, editing the piano roll, and writing with Copilot"
      >
        {loadVideo ? (
          <source src="/videos/hero-bg.mp4" type="video/mp4" />
        ) : null}
      </video>
    </div>
  );
}
