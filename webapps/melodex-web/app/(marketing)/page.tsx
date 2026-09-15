import {
  Footer,
  Hero,
  HomeCapabilities,
  HomeCta,
  HomeFeatures,
  HomeFeed,
  HomeFrontier,
  HomeQuotes,
  HomeSurfaces,
  HomeTrust,
} from "@/components/landing";
import { getAllBlogPosts } from "@/lib/blogs";
import { getChangelogEntries } from "@/lib/changelogs";

export default function Home() {
  const changelog = getChangelogEntries().slice(0, 4);
  const posts = getAllBlogPosts().slice(0, 4);

  return (
    <>
      <main className="flex-1 bg-mdx-canvas">
        <Hero />
        <HomeTrust />
        <HomeCapabilities />
        <HomeFeatures />
        <HomeSurfaces />
        <HomeQuotes />
        <HomeFrontier />
        <HomeFeed changelog={changelog} posts={posts} />
        <HomeCta />
      </main>
      <Footer />
    </>
  );
}
