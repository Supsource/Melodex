import type { Metadata } from "next";

import { ContentPage } from "@/components/content/content-page";
import { getPrivacyPolicy } from "@/lib/content/legal";

const policy = getPrivacyPolicy();

export const metadata: Metadata = {
  title: "Privacy Policy — Melodex Studio",
  description: policy.description,
};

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
