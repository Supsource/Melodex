"use client";

import { PhoneCall } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";

export const pricingFaqItems = [
  {
    question: "What counts as an AI generation vs an AI edit?",
    answer:
      "A generation creates a new track or project from a prompt. An edit modifies what you already have — swapping an instrument, re-harmonizing 4 bars, extending a section, or remixing a stem. Generations are heavier, edits are lightweight.",
  },
  {
    question: "Can I use music made on Hobby commercially?",
    answer:
      "Yes. Every plan — including Hobby — includes commercial use for music you create in Melodex Studio. Exports (WAV, MIDI, stems on Creator/Label) are yours to release, sync, or sell. Samples and instruments are cleared for commercial use.",
  },
  {
    question: "What happens if I hit my monthly limit?",
    answer:
      "You can keep editing, arranging, and exporting. New AI generations and AI edits pause until your next billing cycle, or you can upgrade immediately — your remaining projects and sounds stay untouched.",
  },
  {
    question: "Can I switch plans or cancel anytime?",
    answer:
      "Yes. Upgrade or downgrade anytime from the app. Changes apply on your next billing period. Canceling keeps your projects and exports; you can continue with local playback and re-subscribe when ready.",
  },
  {
    question: "Will I lose projects if I downgrade from Creator to Hobby?",
    answer:
      "Nothing is deleted. Projects remain in your cloud. On Hobby, the 8-tracks-per-project limit applies to new edits and generations — existing projects with more tracks stay playable and exportable.",
  },
  {
    question: "What's in the full instrument & sample library?",
    answer:
      "Hobby includes a curated 500+ instruments, 500+ MIDI samples, 250+ audio samples and 100+ templates to get started. Creator and Label unlock the full library — every instrument, sample, and template we ship, plus all future drops.",
  },
  {
    question: "Do I need Melodex Studio to keep my exports?",
    answer:
      "No. WAV, MIDI, and stems (Creator/Label) are standard files you own forever. Use them in any DAW, share them, or archive them. Your Melodex project file stays editable in Studio whenever you return.",
  },
  {
    question: "How do the 5 collaboration seats on Label work?",
    answer:
      "Invite up to 5 teammates to your workspace. You share unlimited cloud projects, co-edit the same timeline, and get dedicated support + early access to new models and mastering tools.",
  },
];

export const homeFaqItems = [
  {
    question: "What is Melodex Studio?",
    answer:
      "Melodex Studio is an AI-native composition environment — you describe what you want to hear, and it generates editable multitrack projects with instruments, MIDI, and audio you can fully control.",
  },
  {
    question: "Do I need music theory to use it?",
    answer:
      "No. Describe the vibe, reference a song, or hum a melody. Melodex handles harmony, arrangement, and sound selection — and you can edit every note, chord, and mix decision afterward.",
  },
  {
    question: "Can I edit everything Melodex generates?",
    answer:
      "Yes. Every generation is a full multitrack project — tempo, key, chords, melody, drums, and instruments are all separate and editable. Generate, then shape it into your own sound.",
  },
  {
    question: "Can I use Melodex with my DAW?",
    answer:
      "Absolutely. Export MIDI, WAV, and stems (Creator/Label) and open them in Ableton, Logic, FL Studio, or any DAW. Your Melodex projects stay editable in Studio whenever you want to revisit them.",
  },
  {
    question: "Who owns the music I create?",
    answer:
      "You do. All plans include commercial use for music you create with Melodex — release it, sync it, or sell it. The instruments and samples are cleared for commercial use.",
  },
  {
    question: "What makes Melodex different from other AI music tools?",
    answer:
      "Most tools give you a flat audio render. Melodex gives you editable projects — separate tracks, MIDI, instruments, and templates — so you can actually finish, mix, and perform the music as yours.",
  },
  {
    question: "Do I need to install anything heavy?",
    answer:
      "Melodex Studio is a lightweight desktop app for Mac and Windows. Projects live in the cloud, instruments stream on demand, and exports work offline once rendered.",
  },
  {
    question: "How do I get started?",
    answer:
      "Download Melodex Studio, start with Hobby to explore ideas, and upgrade to Creator or Label when you want more generations, unlimited tracks, and collaboration. Reach out and we’ll help you pick the right plan.",
  },
];

interface FAQProps {
  heading?: string;
  highlight?: string;
  description?: string;
  items?: typeof pricingFaqItems;
}

export function FAQ({
  heading = "Questions about",
  highlight = "pricing?",
  description = "Choose the plan that fits how you create. Here are the questions creators ask most before picking Hobby, Creator, or Label.",
  items = pricingFaqItems,
}: FAQProps) {
  return (
    <div className="w-full border-t border-mdx-border bg-mdx-bg py-20 lg:py-32">
      <div className="mx-auto max-w-6xl px-6 md:px-8">
        <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
          {/* Left — intro */}
          <div className="flex flex-col gap-8">
            <div className="flex flex-col gap-4">
              <div>
                <Badge
                  variant="outline"
                  className="border-mdx-accent/20 bg-mdx-accent/10 px-3 py-1 text-[11px] font-medium uppercase tracking-widest text-mdx-accent"
                >
                  FAQ
                </Badge>
              </div>
              <div className="flex flex-col gap-3">
                <h3 className="max-w-xl text-left text-3xl font-medium tracking-tighter text-mdx-fg md:text-5xl">
                  {heading}{" "}
                  <span className="font-serif italic font-normal text-mdx-accent">
                    {highlight}
                  </span>
                </h3>
                <p className="max-w-xl text-left text-[15px] leading-relaxed text-mdx-fg-muted lg:max-w-lg">
                  {description}
                </p>
              </div>
            </div>

            <div>
              <Button
                variant="outline"
                className="gap-2 rounded-full border-mdx-border-strong bg-transparent text-mdx-fg hover:border-mdx-accent hover:bg-mdx-accent/10 hover:text-mdx-accent"
                asChild
              >
                <Link href="mailto:support@melodex.studio">
                  Any questions? Reach out <PhoneCall className="h-4 w-4" />
                </Link>
              </Button>
            </div>
          </div>

          {/* Right — accordion */}
          <Accordion type="single" collapsible className="w-full">
            {items.map((item, index) => (
              <AccordionItem key={index} value={`item-${index}`}>
                <AccordionTrigger className="text-left">
                  {item.question}
                </AccordionTrigger>
                <AccordionContent>{item.answer}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </div>
    </div>
  );
}
