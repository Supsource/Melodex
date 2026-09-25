"use client";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { StorePill } from "@/components/landing/store";
import { pricingFaqItems, type FaqItem } from "@/lib/content/faq";

interface FAQProps {
  heading?: string;
  highlight?: string;
  description?: string;
  items?: FaqItem[];
}

export function FAQ({
  heading = "Questions about",
  highlight = "pricing?",
  description = "Choose the plan that fits how you create. Here are the questions people ask most before picking Free, Hobby, Creator, or Producer.",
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
            <StorePill href="mailto:support@melodexstudio.com">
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
                <AccordionTrigger>
                  {item.question}
                </AccordionTrigger>
                <AccordionContent>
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
