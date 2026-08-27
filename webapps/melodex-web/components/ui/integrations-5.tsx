import type { ReactNode } from "react";
import Link from "next/link";
import {
  Instagram,
  SoundCloud,
  Spotify,
  TikTok,
  X as XLogo,
  YouTube,
} from "@aliimam/logos";

import { Button } from "@/components/ui/button";
import { LogoIcon } from "@/components/ui/integrations-5-utils/logo";
import { cn } from "@/lib/utils";

export function Integrations() {
  return (
    <section className="bg-mdx-bg">
      <div className="pt-8 pb-24 md:pt-10 md:pb-32">
        <div className="mx-auto max-w-5xl px-6">
          <div className="aspect-16/10 group relative mx-auto flex max-w-[22rem] items-center justify-between sm:max-w-sm">
            <div
              role="presentation"
              className="absolute inset-0 z-10 aspect-square animate-spin items-center justify-center rounded-full border-t border-foreground/5 bg-linear-to-b from-mdx-accent/20 to-transparent to-25% opacity-0 duration-[3.5s] group-hover:opacity-100"
            />
            <div
              role="presentation"
              className="absolute inset-16 z-10 aspect-square scale-90 animate-spin items-center justify-center rounded-full border-t border-foreground/5 bg-linear-to-b from-mdx-accent-muted/25 to-transparent to-25% opacity-0 duration-[3.5s] group-hover:opacity-100"
            />
            <div className="absolute inset-0 flex aspect-square items-center justify-center rounded-full border-t bg-linear-to-b from-muted-foreground/15 to-transparent to-25%">
              <IntegrationCard className="-translate-x-1/6 absolute top-1/4 left-0 -translate-y-1/4">
                <YouTube />
              </IntegrationCard>
              <IntegrationCard className="absolute top-0 -translate-y-1/2">
                <Instagram />
              </IntegrationCard>
              <IntegrationCard className="translate-x-1/6 absolute top-1/4 right-0 -translate-y-1/4">
                <XLogo />
              </IntegrationCard>
            </div>
            <div className="absolute inset-16 flex aspect-square scale-90 items-center justify-center rounded-full border-t bg-linear-to-b from-muted-foreground/15 to-transparent to-25%">
              <IntegrationCard className="absolute top-0 -translate-y-1/2">
                <Spotify />
              </IntegrationCard>
              <IntegrationCard className="absolute top-1/4 left-0 -translate-x-1/4 -translate-y-1/4">
                <TikTok />
              </IntegrationCard>
              <IntegrationCard className="absolute top-1/4 right-0 translate-x-1/4 -translate-y-1/4">
                <SoundCloud />
              </IntegrationCard>
            </div>
            <div className="absolute inset-x-0 bottom-0 mx-auto my-2 flex w-fit justify-center gap-2">
              <div className="relative z-20 rounded-full border border-mdx-border bg-mdx-bg-subtle p-1">
                <IntegrationCard
                  className="size-16 border-mdx-border-strong bg-mdx-bg shadow-xl shadow-black/40"
                  isCenter={true}
                >
                  <LogoIcon className="text-mdx-accent" />
                </IntegrationCard>
              </div>
            </div>
          </div>
          <div className="relative z-20 mx-auto mt-12 max-w-lg space-y-6 bg-linear-to-t from-mdx-bg from-55% text-center">
            <h2 className="text-balance font-serif text-3xl font-normal tracking-tight text-mdx-fg md:text-4xl">
              Compose here. Upload everywhere.
            </h2>
            <p className="text-mdx-fg-muted">
              Finish a track in Melodex, then ship it to YouTube, Instagram, X,
              Spotify, TikTok, and SoundCloud — one session, every platform.
            </p>

            <Button variant="outline" size="sm" asChild>
              <Link href="/download">Get Started</Link>
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}

function IntegrationCard({
  children,
  className,
  isCenter = false,
}: {
  children: ReactNode;
  className?: string;
  isCenter?: boolean;
}) {
  return (
    <div
      className={cn(
        "relative z-30 flex size-12 overflow-hidden rounded-full border border-mdx-border bg-mdx-bg-elevated shadow-sm shadow-black/20 backdrop-blur-md",
        className
      )}
    >
      <div className={cn("m-auto size-fit *:size-5", isCenter && "*:size-8")}>
        {children}
      </div>
    </div>
  );
}

export default Integrations;
