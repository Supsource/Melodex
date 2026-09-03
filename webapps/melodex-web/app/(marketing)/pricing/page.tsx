import type { Metadata } from "next";

import { Footer } from "@/components/landing";
import { FAQ } from "@/components/ui/faq-section";
import { PricingSection } from "@/components/ui/pricing-section";

export const metadata: Metadata = {
  title: "Pricing — Melodex Studio",
  description:
    "Hobby, Creator, and Label plans for Melodex Studio, the AI-native composition environment.",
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
