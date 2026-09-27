import { Footer } from "@/components/landing";
import { FAQ } from "@/components/ui/faq-section";
import { PricingSection } from "@/components/ui/pricing-section";
import { pricingFaqItems } from "@/lib/content/faq";
import { createPageMetadata, JsonLd } from "@/lib/seo";

export const metadata = createPageMetadata({
  title: "Pricing for an AI-Native Music Studio",
  description:
    "Compare Free, Hobby, Creator, and Producer plans for Melodex Studio. The desktop DAW stays usable for free; paid plans add more AI Audio Generations, MIDI Generations, and AI MIDI Edits.",
  path: "/pricing",
});

export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<{ checkout?: string }>;
}) {
  const params = await searchParams;
  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: pricingFaqItems.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };

  return (
    <>
      <JsonLd data={faqSchema} />
      <main className="flex-1">
        <PricingSection checkoutFailed={params.checkout === "failed"} />
        <FAQ />
      </main>
      <Footer />
    </>
  );
}
