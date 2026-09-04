"use client";

import { Building, DollarSign, Headphones, List, Zap } from "lucide-react";
import { useState, type ComponentType } from "react";

import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

type FeatureKey = "integration" | "features" | "pricing" | "support";
type CategoryKey = "general" | FeatureKey;
type CopyBlock = {
  description: string;
  features: Record<FeatureKey, string>;
};

type Solution = {
  name: string;
  logoSrc: string;
  onLight?: boolean;
  copy: CopyBlock;
  melodex: CopyBlock;
};

const MELODEX_LOGO = "/brand/icon.png";

const solutions: Record<string, Solution> = {
  flStudio: {
    name: "FL Studio",
    logoSrc: "/externalLogos/FlStudio.png",
    copy: {
      description:
        "A pattern-first DAW from 1998’s playbook. Powerful once you have already learned the channel rack — useless at the blank page. You click every note in by hand.",
      features: {
        integration:
          "Locked to Image-Line’s world. Moving a project out means stems, MIDI dumps, and rebuilding the mix from scratch. No AI session that travels with you.",
        features:
          "Great piano roll. Zero copilot. No prompt-to-arrangement, no language edits, no “write the second verse.” You still start from an empty pattern.",
        pricing:
          "“Lifetime license” until you need the next edition: Fruity, Producer, Signature, All Plugins — pay again to unlock the tools you thought you bought.",
        support:
          "Forums and tickets. When you are stuck at 2am, you are searching old threads, not talking to a studio that can change the track for you.",
      },
    },
    melodex: {
      description:
        "Melodex is the AI-native music OS. Describe the record. Get a full arrangement, MIDI, and mix-ready clips — then edit with language. FL asks you to draw. Melodex writes with you.",
      features: {
        integration:
          "One studio that stays in sync everywhere, plus MIDI and stem export if you ever want FL’s plugins. You are not rebuilding a session just to work on another machine.",
        features:
          "Narrative production, piano roll, drum grid, mixer, FX, and an AI copilot that generates, regenerates, and edits clips on command. That is the whole workflow FL never built.",
        pricing:
          "Hobby, Creator, or Label — the full engine on every plan. You are not buying a higher SKU to get a usable piano roll or a second synth.",
        support:
          "The product itself unblocks you: ask the copilot. Plus docs and priority human help on Creator and Label — minutes, not forum archaeology.",
      },
    },
  },
  logicPro: {
    name: "Logic Pro",
    logoSrc: "/externalLogos/Logicpro-icon.png",
    copy: {
      description:
        "Apple’s Mac-only DAW. Beautiful stock sounds — if you already own the hardware, already know the arrange window, and are willing to place every region yourself.",
      features: {
        integration:
          "Mac or nothing. Windows producers are locked out. Round-tripping to any other DAW is still stems and MIDI. Your studio dies when the laptop does.",
        features:
          "Alchemy and scoring are deep. Composition is still mouse-and-click. There is no copilot that can rewrite a chorus, change key, or structure a song from a sentence.",
        pricing:
          "A cheap App Store price hides the real bill: a Mac, Apple silicon, and staying on Apple’s upgrade treadmill forever.",
        support:
          "AppleCare is for hardware. Music questions go to forums. Logic will not regenerate a section because you asked it to.",
      },
    },
    melodex: {
      description:
        "Melodex is the studio that is not a Mac accessory. Write in language, get a DAW-grade timeline, and open it on the machine you actually use — not the one Apple sold you.",
      features: {
        integration:
          "Sessions, stems, and project state follow you. Export to Logic if a room demands it. You never wait on Apple silicon to start writing.",
        features:
          "Ask for the verse, the drum pattern, the key change — then edit MIDI, mixer, and FX in the same surface. Logic stores instruments. Melodex writes the song.",
        pricing:
          "Pay for creation, not for a new Mac. Every Melodex plan includes the composition engine Logic never shipped.",
        support:
          "Talk to the copilot in the session. Priority humans on Creator and Label. You are not filing a ticket about a dongle to finish a cue.",
      },
    },
  },
  ableton: {
    name: "Ableton Live",
    logoSrc: "/externalLogos/Ableton-Logo.png",
    onLight: true,
    copy: {
      description:
        "A performance DAW. Session View is legendary for DJs who already have clips. It will not invent those clips. Empty slots stay empty until you fill them.",
      features: {
        integration:
          "Max for Live is a second career. Getting a Live set into any other DAW is still a stem-and-MIDI rebuild. The “session” is trapped in Ableton.",
        features:
          "You launch loops. You still write every clip. No language-to-arrangement, no surgical AI edits, no “make this drop twice as long.” Arrangement is homework after the jam.",
        pricing:
          "Intro is a teaser. Standard is incomplete. Suite is the real product — and every major version is another invoice.",
        support:
          "Docs and tickets. If your rack is custom, you are on your own. Live will not rewrite the song because you asked.",
      },
    },
    melodex: {
      description:
        "Melodex writes the set Ableton expects you to already have. Prompt the track, get clips and a full arrangement, then perform it anywhere — without living inside Session View to compose.",
      features: {
        integration:
          "MIDI and stems out to Live if you want the stage. Melodex is the source of the music, not a loop graveyard you have to fill by hand.",
        features:
          "Copilot generates clips, structure, and mixer moves from language. Piano roll and drum grid included. Ableton launches what you made. Melodex makes it.",
        pricing:
          "The full writing engine on every plan. You are not upsold from Intro to Suite just to finish a song that Melodex already arranged.",
        support:
          "Ask the copilot to fix the verse. Humans on paid plans when you need them. No Max for Live rabbit hole required to ship a record.",
      },
    },
  },
  proTools: {
    name: "Pro Tools",
    logoSrc: "/externalLogos/ProTools.svg",
    copy: {
      description:
        "The mix-room standard. Built for engineers who already have the music. If the idea is not recorded yet, Pro Tools is an empty console with a certification exam attached.",
      features: {
        integration:
          "Avid hardware first. Creative tools last. There is no AI composition layer, and no session that writes music — only one that waits for you to record it.",
        features:
          "Surgical audio editing. Zero songwriting intelligence. It will not generate MIDI, structure a track, or change the arrangement because you described it.",
        pricing:
          "Artist / Studio / Ultimate subscriptions, plus interfaces, surfaces, and support contracts. You pay studio rent before you have a song.",
        support:
          "Certified training is the product. Fast Avid help sits behind the expensive plan. The software will not compose its way out of a blank playlist.",
      },
    },
    melodex: {
      description:
        "Melodex is the studio that exists before the mix. It writes, arranges, and mixes a first-class version of the idea — so Pro Tools is optional, not a prerequisite to making music.",
      features: {
        integration:
          "Export stems when a room demands Avid. Until then, Melodex is the full path: generate, edit, mix, export. You are not renting a Pro Tools seat to start.",
        features:
          "AI copilot, piano roll, drum grid, mixer, and FX in one OS. Pro Tools finishes other people’s tracks. Melodex creates yours.",
        pricing:
          "Creator pricing for people who make records. No Ultimate tax, no control-surface tax, no “you must be certified” tax to get notes on a grid.",
        support:
          "The copilot is the first responder. Priority humans on Creator and Label. You do not need a week of Pro Tools 101 to hear your song.",
      },
    },
  },
  cubase: {
    name: "Cubase",
    logoSrc: "/externalLogos/cubase.webp",
    copy: {
      description:
        "Steinberg’s classic composer DAW. Deep MIDI if you survive the interface. It assumes you already know how a 1990s arrange window works — and it will not write a bar for you.",
      features: {
        integration:
          "VST is native. Everything else is an export. There is no AI session, no language layer, no studio that follows you without a Cubase install.",
        features:
          "Expression maps and scoring for people who already compose. Dense, dated UX. Nothing generates the piece. You configure the studio, then you work.",
        pricing:
          "Elements withholds features. Artist is a middle rung. Pro is the real product — then you pay again for the next major version.",
        support:
          "Help Center and dealer courses. If you cannot find the inspector, that is the learning curve. Cubase will not compose the missing melody.",
      },
    },
    melodex: {
      description:
        "Melodex is what Cubase would be if it were built for making music, not for configuring a studio. Describe the cue. Get MIDI on a timeline. Edit in language. Ship.",
      features: {
        integration:
          "Export MIDI into Cubase only if you want a specific VST. Day to day, Melodex is the DAW: generate, arrange, mix, export — no inspector maze.",
        features:
          "Narrative production, piano roll, drum grid, mixer, and copilot. Cubase hides power behind panels. Melodex puts the music in front of you.",
        pricing:
          "One plan. The full composition engine. No Elements / Artist / Pro ladder just to get a usable writing surface.",
        support:
          "Ask the copilot. Get a human on paid plans. You should never need a Cubase textbook to hear the next eight bars.",
      },
    },
  },
};

const categories: {
  key: CategoryKey;
  label: string;
  icon: ComponentType<{ className?: string }>;
}[] = [
  { key: "general", label: "General", icon: Building },
  { key: "integration", label: "Integration", icon: Zap },
  { key: "features", label: "Features", icon: List },
  { key: "pricing", label: "Pricing", icon: DollarSign },
  { key: "support", label: "Support", icon: Headphones },
];

function cellCopy(block: CopyBlock, key: CategoryKey) {
  return key === "general" ? block.description : block.features[key];
}

function BrandMark({
  src,
  label,
  size = "sm",
  onLight = false,
  lockup = false,
}: {
  src: string;
  label: string;
  size?: "sm" | "md";
  onLight?: boolean;
  lockup?: boolean;
}) {
  if (lockup) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={label}
        className={cn(
          "pointer-events-none h-auto shrink-0 object-contain object-left",
          size === "sm" ? "h-6 w-auto" : "h-9 w-auto"
        )}
      />
    );
  }

  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-md",
        size === "sm" ? "size-6" : "size-9",
        onLight ? "bg-white p-0.5" : "bg-[#1c2b33]"
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- mixed png/svg/ico from /public */}
      <img
        src={src}
        alt={label}
        className="pointer-events-none size-full object-contain"
      />
    </span>
  );
}

export function Compare1() {
  const [activeTab, setActiveTab] = useState("flStudio");

  return (
    <section className="bg-white px-4 py-16 md:px-8 md:py-24">
      <div className="mx-auto w-full max-w-[1440px]">
        <div className="mb-12 max-w-2xl">
          <p className="text-[14px] font-medium text-[#5d6c7b]">Compare</p>
          <h2
            className="mt-3 font-medium tracking-tight text-[#1c2b33]"
            style={{ fontSize: "clamp(2rem, 4vw, 3rem)", lineHeight: 1.2 }}
          >
            Built to replace the blank session
          </h2>
          <p className="mt-4 text-[18px] leading-[1.44] text-[#5d6c7b]">
            Traditional DAWs wait for you to click. Melodex writes from
            language — then lets you finish like a pro.
          </p>
        </div>

        <Tabs
          value={activeTab}
          onValueChange={(value) => {
            const y = window.scrollY;
            setActiveTab(value);
            requestAnimationFrame(() => {
              window.scrollTo({ top: y, left: 0 });
            });
          }}
        >
          <TabsList className="flex h-auto w-full flex-wrap justify-start gap-2 bg-transparent p-0">
            {Object.entries(solutions).map(([key, solution]) => (
              <TabsTrigger
                key={key}
                value={key}
                className="flex shrink-0 items-center gap-2 rounded-full border-2 border-transparent px-3 py-2 text-[#1c2b33] shadow-none data-[state=active]:border-[rgba(10,19,23,0.12)] data-[state=active]:bg-[#f1f4f7] data-[state=active]:text-[#1c2b33] data-[state=active]:shadow-none"
              >
                <BrandMark
                  src={solution.logoSrc}
                  label={solution.name}
                  onLight={solution.onLight}
                />
                <span className="text-sm font-medium text-inherit">
                  {solution.name}
                </span>
              </TabsTrigger>
            ))}
          </TabsList>

          <Separator className="my-6 bg-[#dee3e9]" />

          {Object.entries(solutions).map(([key, solution]) => (
            <TabsContent key={key} value={key} className="mt-0 outline-none">
              <div className="overflow-hidden rounded-[24px] border border-[#dee3e9] bg-white">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px]">
                    <thead>
                      <tr className="border-b border-[#dee3e9] bg-[#f7f8fa]">
                        <th className="border-r border-[#dee3e9] p-6 text-left font-medium text-[#1c2b33]">
                          Compare
                        </th>
                        <th className="min-w-[280px] border-r border-[#dee3e9] p-6 text-center">
                          <div className="flex items-center justify-center gap-3">
                            <BrandMark
                              src={MELODEX_LOGO}
                              label="Melodex"
                              size="md"
                              lockup
                            />
                            <div className="text-left">
                              <div className="text-lg font-bold">Melodex</div>
                              <div className="text-xs font-normal text-[#5d6c7b]">
                                AI DAW
                              </div>
                            </div>
                          </div>
                        </th>
                        <th className="min-w-[280px] p-6 text-center">
                          <div className="flex items-center justify-center gap-3">
                            <BrandMark
                              src={solution.logoSrc}
                              label={solution.name}
                              size="md"
                              onLight={solution.onLight}
                            />
                            <div className="text-left">
                              <div className="text-lg font-bold">
                                {solution.name}
                              </div>
                              <div className="text-xs font-normal text-[#5d6c7b]">
                                Traditional DAW
                              </div>
                            </div>
                          </div>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {categories.map((category, index) => {
                        const Icon = category.icon;
                        const isLast = index === categories.length - 1;

                        return (
                          <tr
                            key={category.key}
                            className={!isLast ? "border-b border-[#dee3e9]" : ""}
                          >
                            <td className="min-w-60 border-r border-[#dee3e9] bg-[#f7f8fa] p-6">
                              <div className="flex items-center gap-2">
                                <Icon className="h-4 w-4" />
                                <span className="font-medium">
                                  {category.label}
                                </span>
                              </div>
                            </td>
                            <td className="border-r border-[#dee3e9] p-6 text-left align-top">
                              <div className="text-sm leading-relaxed text-[#5d6c7b]">
                                {cellCopy(solution.melodex, category.key)}
                              </div>
                            </td>
                            <td className="p-6 text-left align-top">
                              <div className="text-sm leading-relaxed text-[#5d6c7b]">
                                {cellCopy(solution.copy, category.key)}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </TabsContent>
          ))}
        </Tabs>
      </div>
    </section>
  );
}

export { Compare1 as Compare };
