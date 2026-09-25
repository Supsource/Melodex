import { ContentPage } from "@/components/content/content-page";
import { getPrivacyPolicy } from "@/lib/content/legal";
import { createPageMetadata } from "@/lib/seo";

const policy = getPrivacyPolicy();

export const metadata = createPageMetadata({
  title: "Privacy Policy",
  description: policy.description,
  path: "/privacy",
});

export default function PrivacyPage() {
  const subtitle = [
    policy.effectiveDate ? `Effective ${policy.effectiveDate}` : null,
    policy.lede,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <ContentPage kicker={policy.kicker} title={policy.title} subtitle={subtitle}>
      {policy.body}
    </ContentPage>
  );
}
