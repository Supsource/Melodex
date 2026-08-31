import type { Metadata } from "next";

import { ContentPage } from "@/components/content/content-page";
import { getAboutPage } from "@/lib/content/about";

const about = getAboutPage();

export const metadata: Metadata = {
  title: "About — Melodex Studio",
  description: about.description,
};

export default function AboutRoute() {
  return (
    <ContentPage title={about.title} subtitle={about.subtitle}>
      {about.body}
    </ContentPage>
  );
}
