import type { Metadata } from "next";

import { Footer } from "@/components/landing";
import { FAQ } from "@/components/ui/faq-section";
import { PricingSection } from "@/components/ui/pricing-section";

export const metadata: Metadata = {
  title: "Pricing — Melodex Studio",
  description:
    "Free, Hobby, Creator, and Label. The studio is free forever. Pay only for AI.",
};

export default function PricingPage() {
  return (
    <>
      <main className="flex-1">
        <PricingSection />
        <FAQ />
      </main>
      <Footer />
    </>
  );
}
