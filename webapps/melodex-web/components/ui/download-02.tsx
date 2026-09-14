"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Apple } from "@aliimam/logos";

import { PageHero } from "@/components/landing/page-hero";
import { StorePill, TextLink } from "@/components/landing/store";
import { Button } from "@/components/ui/button";
import {
  detectDownloadOs,
  type DesktopRelease,
  type DownloadOsHint,
} from "@/lib/desktop-release";
import { cn } from "@/lib/utils";

function WindowsIcon({ size = 40 }: { size?: number }) {
  return (
    <svg
      role="img"
      aria-label="Windows"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="currentColor"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path d="M0,0H11.377V11.372H0ZM12.623,0H24V11.372H12.623ZM0,12.623H11.377V24H0Zm12.623,0H24V24H12.623" />
    </svg>
  );
}

const goldButtonClass =
  "mx-auto h-12 w-full max-w-sm rounded-full bg-[#b28735] text-white hover:bg-[#946b24]";
const outlineButtonClass =
  "mx-auto h-12 w-full max-w-sm rounded-full border-[rgba(10,19,23,0.12)] text-[#1c2b33]";

function Download2({ release }: { release: DesktopRelease }) {
  const [os, setOs] = useState<DownloadOsHint | null>(null);
  const dmg = release.artifacts.macArm64Dmg;
  const zip = release.artifacts.macArm64Zip;
  const win = release.artifacts.winX64Nsis;

  useEffect(() => {
    setOs(detectDownloadOs(navigator.userAgent, navigator.platform));
  }, []);

  return (
    <section className="bg-white pt-28 pb-24 sm:pt-32 sm:pb-32">
      <div className="mx-auto w-full max-w-[1440px] px-6 md:px-8">
        <h2
          className="mb-3 w-full text-center font-medium tracking-tight text-[#1c2b33]"
          style={{ fontSize: "clamp(2rem, 4.5vw, 3rem)", lineHeight: 1.16 }}
        >
          Compose anywhere
        </h2>
        <p className="mb-10 w-full text-center text-[16px] text-[#5d6c7b]">
          Melodex Studio {release.version}
        </p>
        <div className="mx-auto grid w-full max-w-4xl items-stretch gap-6 md:grid-cols-2">
          <div
            className={cn(
              "flex flex-col rounded-[24px] bg-[#f1f4f7] p-10",
              os === "mac" && "ring-2 ring-[#b28735]"
            )}
          >
            <Apple size={50} />
            <h2 className="mt-10 w-full text-4xl font-medium tracking-tight text-[#1c2b33]">
              macOS
            </h2>
            <div className="mt-10 space-y-2">
              <Button asChild className={goldButtonClass}>
                <a href={dmg.url} download={dmg.downloadFilename}>
                  Apple Silicon (.dmg)
                </a>
              </Button>
              <Button asChild variant="outline" className={outlineButtonClass}>
                <a href={zip.url} download={zip.downloadFilename}>
                  Apple Silicon (.zip)
                </a>
              </Button>
              <Button
                disabled
                variant="outline"
                className={`${outlineButtonClass} disabled:opacity-50`}
              >
                Intel — coming soon
              </Button>
            </div>
            <div className="mt-auto pt-10">
              <p className="text-[13px] font-bold text-mdx-ink">Minimum</p>
              <ul className="mt-1 space-y-0.5 text-[13px] text-mdx-muted">
                <li>macOS 12 Monterey or later</li>
                <li>4 GB RAM</li>
                <li>1 GB available storage</li>
              </ul>
              <p className="mt-6 text-[13px] font-bold text-mdx-ink">
                Recommended
              </p>
              <ul className="mt-1 space-y-0.5 text-[13px] text-mdx-muted">
                <li>8 GB RAM</li>
                <li>SSD</li>
              </ul>
            </div>
          </div>

          <div
            className={cn(
              "flex flex-col rounded-[24px] bg-[#f1f4f7] p-10",
              os === "win" && "ring-2 ring-[#b28735]"
            )}
          >
            <WindowsIcon size={50} />
            <h2 className="mt-10 w-full text-4xl font-medium tracking-tight text-[#1c2b33]">
              Windows
            </h2>
            <div className="mt-10 space-y-2">
              <Button asChild className={goldButtonClass}>
                <a href={win.url} download={win.downloadFilename}>
                  Windows x64
                </a>
              </Button>
            </div>
            <div className="mt-auto pt-10">
              <p className="text-[13px] font-bold text-mdx-ink">Minimum</p>
              <ul className="mt-1 space-y-0.5 text-[13px] text-mdx-muted">
                <li>Windows 10 64-bit or later</li>
                <li>4 GB RAM</li>
                <li>1 GB available storage</li>
              </ul>
              <p className="mt-6 text-[13px] font-bold text-mdx-ink">
                Recommended
              </p>
              <ul className="mt-1 space-y-0.5 text-[13px] text-mdx-muted">
                <li>8 GB RAM</li>
                <li>SSD</li>
              </ul>
            </div>
          </div>
        </div>
        <p className="mt-6 w-full text-center text-[14px] text-[#5d6c7b]">
          Melodex Studio is available for macOS Apple Silicon and Windows 10/11
          x64.
        </p>
        <p className="my-6 w-full text-center text-[14px] text-[#5d6c7b]">
          Need a previous version of Melodex Studio?{" "}
          <TextLink href="/changelogs">View all releases</TextLink>
        </p>
        <h2 className="mdx-display text-[28px] text-mdx-ink">
          Want to explore cutting-edge composition features?
        </h2>
        <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-mdx-muted">
          Melodex Next is early access to experimental composition tools. Watch
          the changelog for builds as they ship.
        </p>
        <div className="mt-6">
          <StorePill href="/changelogs">See changelog</StorePill>
        </div>
      </div>
    </section>
  );
}

export { Download2 };
