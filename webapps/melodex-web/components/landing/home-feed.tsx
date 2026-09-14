import Link from "next/link";

import { Reveal } from "@/components/landing/reveal";
import { TextLink } from "@/components/landing/store";
import type { BlogPostMeta } from "@/lib/blogs/types";
import type { ChangelogEntry } from "@/components/ui/changelog-1";

export function HomeFeed({
  changelog,
  posts,
}: {
  changelog: ChangelogEntry[];
  posts: BlogPostMeta[];
}) {
  return (
    <section className="bg-mdx-canvas px-5 py-16 md:px-8 md:py-24">
      <div className="mx-auto grid max-w-[1180px] gap-16 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-20">
        <Reveal>
          <h2
            className="mdx-display text-mdx-ink"
            style={{ fontSize: "clamp(1.8rem, 3vw, 2.4rem)" }}
          >
            Changelog
          </h2>
          <ul className="mt-8 divide-y divide-mdx-hairline border-y border-mdx-hairline">
            {changelog.map((entry) => (
              <li key={`${entry.version}-${entry.title}`}>
                <Link
                  href="/changelogs"
                  className="flex items-baseline justify-between gap-6 py-3.5 text-[13px] transition-opacity hover:opacity-70"
                >
                  <span className="shrink-0 text-mdx-muted">
                    {entry.date || entry.version}
                  </span>
                  <span className="flex-1 text-right text-mdx-ink">
                    {entry.title}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <TextLink href="/changelogs" className="mt-5">
            See what&apos;s new in Melodex
          </TextLink>
        </Reveal>

        <Reveal delay={0.06}>
          <p className="max-w-md text-[13px] leading-relaxed text-mdx-muted">
            Melodex is a small studio building Tansen and the tools around it —
            so writing music can start from a sentence and still end in a
            session you own.
          </p>
          <h2
            className="mdx-display mt-12 text-mdx-ink"
            style={{ fontSize: "clamp(1.8rem, 3vw, 2.4rem)" }}
          >
            Recent highlights
          </h2>
          <ul className="mt-8 divide-y divide-mdx-hairline border-y border-mdx-hairline">
            {posts.map((post) => (
              <li key={post.slug}>
                <Link
                  href={`/blog/${post.slug}`}
                  className="flex flex-col gap-1 py-4 transition-opacity hover:opacity-70 sm:flex-row sm:items-baseline sm:justify-between sm:gap-8"
                >
                  <span className="text-[13px] text-mdx-muted">
                    {post.category}
                  </span>
                  <span className="flex-1 text-mdx-ink sm:text-right">
                    {post.title}
                  </span>
                  <span className="text-[13px] text-mdx-muted sm:w-36 sm:text-right">
                    {post.author}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <TextLink href="/blog" className="mt-5">
            View all posts
          </TextLink>
        </Reveal>
      </div>
    </section>
  );
}
