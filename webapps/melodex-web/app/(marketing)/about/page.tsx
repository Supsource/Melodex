import type { Metadata } from "next";

import { AboutStory } from "@/components/content/about-story";
import { Footer } from "@/components/landing";
import { getAboutPage } from "@/lib/content/about";

const about = getAboutPage();

export const metadata: Metadata = {
  title: "About — Melodex Studio",
  description: about.description,
};

export default function AboutRoute() {
  return (
    <>
      <AboutStory
        title={about.title}
        subtitle={about.subtitle}
        body={about.body}
      />
      <Footer />
    </>
  );
}
