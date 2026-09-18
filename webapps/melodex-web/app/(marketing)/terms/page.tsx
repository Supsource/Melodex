import { ContentPage } from "@/components/content/content-page";
import { getTermsOfService } from "@/lib/content/legal";
import { createPageMetadata } from "@/lib/seo";

const terms = getTermsOfService();

export const metadata = createPageMetadata({
  title: "Terms of Service",
  description: terms.description,
  path: "/terms",
});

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
