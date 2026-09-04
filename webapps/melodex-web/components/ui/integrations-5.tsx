import type { ReactNode } from "react";
import {
  Instagram,
  SoundCloud,
  Spotify,
  TikTok,
  X as XLogo,
  YouTube,
} from "@aliimam/logos";

import { StorePill } from "@/components/landing/store";
import { LogoIcon } from "@/components/ui/integrations-5-utils/logo";
import { cn } from "@/lib/utils";

export function Integrations() {
  return (
    <section className="bg-white">
      <div className="pt-8 pb-24 md:pt-10 md:pb-32">
        <div className="mx-auto max-w-5xl px-6">
          <div className="aspect-16/10 group relative mx-auto flex max-w-[22rem] items-center justify-between sm:max-w-sm">
            <div
              role="presentation"
              className="absolute inset-0 z-10 aspect-square animate-spin items-center justify-center rounded-full border-t border-foreground/5 bg-linear-to-b from-[#b28735]/20 to-transparent to-25% opacity-0 duration-[3500ms] group-hover:opacity-100"
            />
            <div
              role="presentation"
              className="absolute inset-16 z-10 aspect-square scale-90 animate-spin items-center justify-center rounded-full border-t border-foreground/5 bg-linear-to-b from-[#b28735]/15 to-transparent to-25% opacity-0 duration-[3500ms] group-hover:opacity-100"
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
              <div className="relative z-20 rounded-full border border-[#dee3e9] bg-[#f1f4f7] p-1">
                <IntegrationCard
                  className="size-16 border-[#dee3e9] bg-white shadow-[0_12px_28px_rgba(0,0,0,0.12)]"
                  isCenter={true}
                >
                  <LogoIcon className="text-[#b28735]" />
                </IntegrationCard>
              </div>
            </div>
          </div>
          <div className="relative z-20 mx-auto mt-12 max-w-lg space-y-6 bg-linear-to-t from-white from-55% text-center">
            <h2
              className="text-balance font-medium tracking-tight text-[#1c2b33]"
              style={{ fontSize: "clamp(1.75rem, 3vw, 2.5rem)", lineHeight: 1.2 }}
            >
              Compose here. Upload everywhere.
            </h2>
            <p className="text-[18px] leading-[1.44] text-[#5d6c7b]">
              Finish a track in Melodex, then ship it to YouTube, Instagram, X,
              Spotify, TikTok, and SoundCloud.
            </p>

            <StorePill href="/download">Get started</StorePill>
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
        "relative z-30 flex size-12 overflow-hidden rounded-full border border-[#dee3e9] bg-white shadow-[0_2px_4px_rgba(0,0,0,0.08)]",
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
