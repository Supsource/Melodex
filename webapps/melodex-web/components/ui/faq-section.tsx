"use client";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { StorePill } from "@/components/landing/store";

export const pricingFaqItems = [
  {
    question: "What counts as an AI generation vs an AI edit?",
    answer:
      "A generation starts something new from a prompt, a track or a whole project. An edit changes what you already have, like swapping an instrument, reworking 4 bars, stretching a section, or remixing a stem. Generations cost more, edits cost less.",
  },
  {
    question: "Can I use music made on Hobby commercially?",
    answer:
      "Yes. Every plan, Hobby included, covers commercial use for music you make in Melodex. Your WAV and MIDI exports are yours to release, sync, or sell, and the built-in sounds are cleared for that.",
  },
  {
    question: "What happens if I hit my monthly limit?",
    answer:
      "Your music stays put and you can keep editing, arranging, and exporting. New AI generations and edits wait until the next cycle, or you can upgrade now and keep going.",
  },
  {
    question: "Can I switch plans or cancel anytime?",
    answer:
      "Yes. Change plans from inside the app whenever you like, it applies from your next billing period. If you cancel, your projects and exports stay, and you can come back later.",
  },
  {
    question: "Will I lose projects if I downgrade from Creator to Hobby?",
    answer:
      "Nothing gets deleted. Your projects stay in the cloud. On Hobby the 8-tracks-per-project limit applies to new edits and generations, but bigger projects still open, play, and export.",
  },
  {
    question: "What's in the full instrument & sample library?",
    answer:
      "Hobby starts you with 500+ instruments, 500+ MIDI clips, 250+ audio samples, and 100+ templates. Creator and Label open the whole thing, everything we ship now plus whatever we add later.",
  },
  {
    question: "Do I need Melodex Studio to keep my exports?",
    answer:
      "No. WAV, MIDI, and stems on Creator and Label are normal files you own for good. Open them in any DAW, share them, back them up. Your Melodex project stays editable whenever you return.",
  },
  {
    question: "How do the 5 collaboration seats on Label work?",
    answer:
      "Invite up to 5 people into your workspace. You share cloud projects, work on the same timeline, and get direct support plus first dibs on new models and mastering tools.",
  },
];

export const homeFaqItems = [
  {
    question: "What is Melodex Studio?",
    answer:
      "A studio where you describe what you want to hear and get real multitrack projects back. Instruments, MIDI, and audio you can change yourself.",
  },
  {
    question: "Do I need music theory to use it?",
    answer:
      "No. Describe the mood, name a reference, or hum something in. Melodex handles the harmony and arrangement, and you can change any note or chord after.",
  },
  {
    question: "Can I edit everything Melodex makes?",
    answer:
      "Yes. Every draft is a normal session with separate tempo, key, chords, drums, and instruments. Take what it gives you and shape it till it sounds like you.",
  },
  {
    question: "Can I use Melodex with my DAW?",
    answer:
      "Yes. Bounce MIDI, WAV, and stems on Creator and Label, then open them in Ableton, Logic, FL Studio, or anything else. Your Melodex session stays editable for next time.",
  },
  {
    question: "Who owns the music I create?",
    answer:
      "You do. Every plan includes commercial use for music you make in Melodex. Release it, sync it, sell it. The built-in sounds are cleared for that.",
  },
  {
    question: "What makes Melodex different from other AI music tools?",
    answer:
      "Most tools hand you a flat audio file. Melodex hands you tracks and MIDI, so you can keep editing, mixing, and finishing the song instead of starting over.",
  },
  {
    question: "Do I need to install anything heavy?",
    answer:
      "It is a small desktop app for Mac and Windows. Projects live in the cloud, instruments stream when you need them, and exports work offline once rendered.",
  },
  {
    question: "How do I get started?",
    answer:
      "Download the app, poke around on Hobby, then move to Creator or Label when you want more generations, more tracks, and collaboration. Write to us and we will help you pick.",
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
    <div className="w-full bg-mdx-canvas py-20 lg:py-28">
      <div className="mx-auto max-w-[1120px] px-5 md:px-6">
        <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
          <div className="flex flex-col gap-8">
            <div className="flex flex-col gap-4">
              <p className="mdx-kicker">FAQ</p>
              <h3
                className="mdx-display max-w-xl text-left text-mdx-ink"
                style={{ fontSize: "clamp(2rem, 4vw, 3rem)" }}
              >
                {heading} {highlight}
              </h3>
              <p className="max-w-xl text-left text-[15px] leading-relaxed text-mdx-muted">
                {description}
              </p>
            </div>
            <StorePill href="mailto:support@melodex.studio">
              Any questions? Reach out
            </StorePill>
          </div>

          <Accordion type="single" collapsible className="w-full">
            {items.map((item, index) => (
              <AccordionItem
                key={index}
                value={`item-${index}`}
                className="border-mdx-hairline"
              >
                <AccordionTrigger className="text-mdx-ink hover:text-mdx-link">
                  {item.question}
                </AccordionTrigger>
                <AccordionContent className="text-mdx-muted">
                  {item.answer}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </div>
    </div>
  );
}
