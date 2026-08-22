"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { motion, type Variants } from "framer-motion";
import { ArrowDown, ArrowRight } from "lucide-react";

const EASE_OUT = [0.22, 1, 0.36, 1] as const;
const HERO_POSTER = "/videos/hero-bg-poster.jpg";

const headlineWords = ["Melodex", "Studio"];
const subheadlineWords = ["AI-native", "composition", "environment"];

const wordReveal: Variants = {
  hidden: { y: "110%" },
  visible: (i: number) => ({
    y: "0%",
    transition: { duration: 0.9, ease: EASE_OUT, delay: 0.15 + i * 0.12 },
  }),
};

const fadeUp: Variants = {
  hidden: { opacity: 0, y: 16 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.6, ease: EASE_OUT, delay: 0.55 + i * 0.08 },
  }),
};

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

    void video.play().catch(() => {
      // Autoplay may be blocked; poster remains visible.
    });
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
    <section className="relative flex min-h-svh flex-col items-center justify-center overflow-hidden px-[var(--mdx-content-padding)]">
      <HeroVideoBackground />

      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-mdx-bg/75"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 60% 45% at 50% 38%, color-mix(in srgb, var(--mdx-accent) 9%, transparent), transparent 70%)",
        }}
      />

      <div className="relative z-10 flex flex-col items-center text-center">
        <h1
          className="font-serif font-normal tracking-tight text-mdx-fg"
          style={{ fontSize: "clamp(3.5rem, 11vw, 9rem)", lineHeight: 1.02 }}
        >
          {headlineWords.map((word, i) => (
            <span key={word} className="inline-block overflow-hidden pb-[0.08em] align-bottom">
              <motion.span
                className="inline-block will-change-transform"
                custom={i}
                variants={wordReveal}
                initial="hidden"
                animate="visible"
              >
                {word}
                {i < headlineWords.length - 1 ? " " : ""}
              </motion.span>
            </span>
          ))}
        </h1>

        <p
          className="mt-[var(--mdx-space-lg)] flex flex-wrap justify-center gap-x-[0.35em] text-mdx-fg-muted"
          style={{ fontSize: "clamp(1.125rem, 2.5vw, 1.75rem)" }}
        >
          {subheadlineWords.map((word, i) => (
            <motion.span
              key={word}
              className={
                word === "AI-native"
                  ? "font-serif italic text-mdx-accent"
                  : undefined
              }
              custom={i}
              variants={fadeUp}
              initial="hidden"
              animate="visible"
            >
              {word}
            </motion.span>
          ))}
        </p>

        <motion.div
          className="mt-[var(--mdx-space-2xl)] flex flex-col items-center gap-[var(--mdx-space-md)] sm:flex-row"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: EASE_OUT, delay: 0.95 }}
        >
          <Link
            href="/download"
            className="group inline-flex items-center gap-2 rounded-full bg-mdx-accent px-8 py-3.5 text-sm font-medium tracking-wide text-mdx-bg transition-colors duration-[var(--mdx-duration-base)] hover:bg-mdx-fg"
          >
            Download
            <ArrowDown
              size={16}
              className="transition-transform duration-[var(--mdx-duration-base)] group-hover:translate-y-0.5"
            />
          </Link>
          <Link
            href="/pricing"
            className="group inline-flex items-center gap-2 rounded-full border border-mdx-border-strong px-8 py-3.5 text-sm font-medium tracking-wide text-mdx-fg transition-colors duration-[var(--mdx-duration-base)] hover:border-mdx-accent hover:text-mdx-accent"
          >
            See Pricing
            <ArrowRight
              size={16}
              className="transition-transform duration-[var(--mdx-duration-base)] group-hover:translate-x-0.5"
            />
          </Link>
        </motion.div>
      </div>

      <motion.div
        aria-hidden
        className="absolute bottom-8 z-10 flex flex-col items-center gap-2 text-mdx-fg-subtle"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.6, duration: 0.8 }}
      >
        <motion.span
          animate={{ y: [0, 6, 0] }}
          transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
        >
          <ArrowDown size={16} />
        </motion.span>
      </motion.div>
    </section>
  );
}
