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
        "A pattern-first DAW a lot of us grew up on. Great once you know the channel rack and playlist. You still build every note by hand, starting from an empty pattern.",
      features: {
        integration:
          "Lives inside Image-Line's world. Taking a project elsewhere usually means bouncing stems and MIDI, then rebuilding the mix.",
        features:
          "Excellent piano roll and step sequencer. No copilot, no prompt to arrangement, no describing a second verse in words.",
        pricing:
          "Tiered by edition: Fruity, Producer, Signature, All Plugins. The higher tiers add the tools most people end up wanting.",
        support:
          "Forums, docs, and tickets. At 2am you are mostly searching old threads.",
      },
    },
    melodex: {
      description:
        "Melodex starts from a sentence and gives you an arrangement with MIDI you can change. If you love FL's piano roll, bounce stems out and finish there.",
      features: {
        integration:
          "Your sessions stay in sync across machines. MIDI and stem export work fine when you want FL's plugins for finishing.",
        features:
          "Describe the track, get drums, bass, chords, and structure, then edit notes, mixer, and FX yourself. Piano roll and drum grid included.",
        pricing:
          "Hobby, Creator, or Producer. The writing engine is included on every plan, no higher SKU needed to arrange a song.",
        support:
          "Ask the copilot inside the session. Docs plus human help on Creator and Producer.",
      },
    },
  },
  logicPro: {
    name: "Logic Pro",
    logoSrc: "/externalLogos/Logicpro-icon.png",
    copy: {
      description:
        "Apple's Mac-only DAW with a deep stock library. Strong if you already own a Mac and know the arrange window. You still place every region yourself.",
      features: {
        integration:
          "Mac only, so Windows producers are out. Moving to another DAW still means stems and MIDI.",
        features:
          "Alchemy, scoring, and Flex tools run deep. Composition is still mouse and keyboard. Nothing rewrites a chorus from a sentence.",
        pricing:
          "Low App Store price, but it assumes a Mac and staying on Apple's upgrade path.",
        support:
          "Apple support covers hardware. Music questions mostly live in forums.",
      },
    },
    melodex: {
      description:
        "Melodex runs on Mac and Windows and starts from words. You get a timeline you can edit, and you can hand it to Logic when a room asks for it.",
      features: {
        integration:
          "Sessions and stems follow you between machines. Export to Logic when you need its instruments or Flex editing.",
        features:
          "Ask for a verse, a drum pattern, or a key change, then tweak MIDI, mixer, and FX in the same window.",
        pricing:
          "Pay for the writing and editing, not new hardware. The composition engine is on every plan.",
        support:
          "Ask the copilot in the session. Human help on Creator and Producer.",
      },
    },
  },
  ableton: {
    name: "Ableton Live",
    logoSrc: "/externalLogos/Ableton-Logo.png",
    onLight: true,
    copy: {
      description:
        "A performance classic. Session View is great for launching clips live. You still need to make those clips first, one by one.",
      features: {
        integration:
          "Max for Live goes deep if you want it to. Moving a Live set to another DAW still means stems and MIDI.",
        features:
          "You launch loops and jam arrangements. Writing the actual clips, longer structures, and drops is manual work after the jam.",
        pricing:
          "Intro, Standard, then Suite as the full version. Each major version is a separate purchase or upgrade.",
        support:
          "Good docs and support tickets. Custom racks and sets are mostly yours to figure out.",
      },
    },
    melodex: {
      description:
        "Melodex writes the starting clips and arrangement for you. Take the MIDI and stems into Live when you want to perform or warp them.",
      features: {
        integration:
          "Export MIDI and stems to Live for the stage. Use Melodex when you need the song sketched fast.",
        features:
          "Copilot builds clips, structure, and basic mixer moves from a prompt. Piano roll and drum grid are built in for hand edits.",
        pricing:
          "The writing engine is on every plan, so you can sketch full songs without stepping up tiers.",
        support:
          "Ask the copilot to change a section. Human help on paid plans when you need it.",
      },
    },
  },
  proTools: {
    name: "Pro Tools",
    logoSrc: "/externalLogos/ProTools.svg",
    copy: {
      description:
        "The mix room standard. Superb for tracking and editing audio that already exists. If the song is not written yet, you start from an empty timeline.",
      features: {
        integration:
          "Built around Avid hardware and post workflows. No composition layer that writes music from a description.",
        features:
          "Precise audio editing and mixing. No MIDI generation, no auto arrangement, no describing a change in words.",
        pricing:
          "Artist, Studio, and Ultimate subscriptions, often plus interfaces and support plans. Costs add up before you have a song.",
        support:
          "Training and certification paths exist for a reason. Good help, usually tied to the higher plans.",
      },
    },
    melodex: {
      description:
        "Melodex is for the part before the mix. It sketches and arranges the idea, so you only open Pro Tools when a session actually needs it.",
      features: {
        integration:
          "Export stems when a studio asks for Avid. Until then, sketch, edit, mix, and export in one place.",
        features:
          "Copilot, piano roll, drum grid, mixer, and FX together. Built to create tracks, not just finish them.",
        pricing:
          "Simple Creator pricing for people making records. No hardware or certification needed to hear an idea.",
        support:
          "The copilot answers first inside the session. Human help on Creator and Producer.",
      },
    },
  },
  cubase: {
    name: "Cubase",
    logoSrc: "/externalLogos/cubase.webp",
    copy: {
      description:
        "Steinberg's long-running composer DAW. Deep MIDI and scoring once you learn the layout. It expects you to write every bar yourself.",
      features: {
        integration:
          "VST runs natively. Anything else leaves through export. No language layer or session that follows you without Cubase installed.",
        features:
          "Expression maps and score tools for people who already compose. Dense interface, nothing that drafts the piece for you.",
        pricing:
          "Elements, Artist, then Pro as the full version. Major versions are paid upgrades.",
        support:
          "Help Center plus third-party courses. Finding the right panel is part of the learning curve.",
      },
    },
    melodex: {
      description:
        "Melodex drafts the cue from a description and puts MIDI on a timeline. Send that MIDI to Cubase only if you want a specific VST there.",
      features: {
        integration:
          "Day to day you can stay in Melodex: sketch, arrange, mix, export. Use Cubase when you need its scoring or instruments.",
        features:
          "Prompt for structure, then edit notes, drums, mixer, and FX by hand. The music stays in front of you.",
        pricing:
          "One writing engine on every plan. No tier ladder just to get a usable sketch surface.",
        support:
          "Ask the copilot, get a human on paid plans. You should not need a textbook to hear the next eight bars.",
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
            Made for the blank page
          </h2>
          <p className="mt-4 text-[18px] leading-[1.44] text-[#5d6c7b]">
            Normal DAWs wait for you to click every note in. Melodex drafts
            the song from a sentence, then hands you the tracks to finish.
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
