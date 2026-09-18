import { AboutStory } from "@/components/content/about-story";
import { Footer } from "@/components/landing";
import { getAboutPage } from "@/lib/content/about";
import { createPageMetadata } from "@/lib/seo";

const about = getAboutPage();

export const metadata = createPageMetadata({
  title: "Why We’re Building Melodex",
  description: about.description,
  path: "/about",
});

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
