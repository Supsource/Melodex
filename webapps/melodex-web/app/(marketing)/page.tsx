import {
  Footer,
  Hero,
  HomeCapabilities,
  HomeCta,
  HomeFeatures,
  HomeFeed,
  HomeQuotes,
  HomeSurfaces,
} from "@/components/landing";
import { FAQ, homeFaqItems } from "@/components/ui/faq-section";
import { getAllBlogPosts } from "@/lib/blogs";
import { getChangelogEntries } from "@/lib/changelogs";

export default function Home() {
  const changelog = getChangelogEntries().slice(0, 4);
  const posts = getAllBlogPosts().slice(0, 4);

  return (
    <>
      <main className="flex-1 bg-mdx-canvas">
        <Hero />
        <HomeCapabilities />
        <HomeFeatures />
        <HomeSurfaces />
        <HomeQuotes />
        <FAQ
          heading="Questions about"
          highlight="Melodex?"
          description="What it is, what you get back, and how it sits next to the DAW you already use."
          items={homeFaqItems}
        />
        <HomeFeed changelog={changelog} posts={posts} />
        <HomeCta />
      </main>
      <Footer />
    </>
  );
}
