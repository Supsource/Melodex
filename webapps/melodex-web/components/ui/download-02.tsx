"use client";

import { Apple } from "@aliimam/logos";

import { PageHero } from "@/components/landing/page-hero";
import { StorePill, TextLink } from "@/components/landing/store";
import { Button } from "@/components/ui/button";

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

const Download2 = () => {
  return (
    <section className="bg-mdx-canvas pb-24">
      <PageHero
        title="Download Melodex"
        description="Compose on macOS and Windows. Finish in Melodex, or take the stems to the DAW you already live in."
      />

      <div className="mx-auto w-full max-w-[1120px] px-5 md:px-6">
        <div className="grid w-full items-stretch gap-3 md:grid-cols-2">
          <div className="flex flex-col rounded-[4px] bg-mdx-surface p-8">
            <Apple size={40} />
            <h2 className="mdx-display mt-8 text-[32px] text-mdx-ink">macOS</h2>
            <div className="mt-8 space-y-2">
              <Button
                disabled
                className="mx-auto h-9 w-full max-w-sm rounded-full bg-mdx-ink text-mdx-canvas disabled:opacity-50"
              >
                Apple Silicon — coming soon
              </Button>
              <Button
                disabled
                variant="outline"
                className="mx-auto h-9 w-full max-w-sm rounded-full border-mdx-hairline text-mdx-ink disabled:opacity-50"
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

          <div className="flex flex-col rounded-[4px] bg-mdx-surface p-8">
            <WindowsIcon size={40} />
            <h2 className="mdx-display mt-8 text-[32px] text-mdx-ink">
              Windows
            </h2>
            <div className="mt-8 space-y-2">
              <Button
                disabled
                className="mx-auto h-9 w-full max-w-sm rounded-full bg-mdx-ink text-mdx-canvas disabled:opacity-50"
              >
                x64 — coming soon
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
        <p className="my-8 w-full text-[13px] text-mdx-muted">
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
};

export { Download2 };
