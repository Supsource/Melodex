import type { Metadata } from "next";

import { ContentPage } from "@/components/content/content-page";
import { getTermsOfService } from "@/lib/content/legal";

const terms = getTermsOfService();

export const metadata: Metadata = {
  title: "Terms of Service — Melodex Studio",
  description: terms.description,
};

export default function TermsPage() {
  const subtitle = [
    terms.effectiveDate ? `Effective ${terms.effectiveDate}` : null,
    terms.lede,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <ContentPage kicker={terms.kicker} title={terms.title} subtitle={subtitle}>
      {terms.body}
    </ContentPage>
  );
}
