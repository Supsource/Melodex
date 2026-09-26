import { MusicIllustration } from "@/components/illustrations/music-illustration";
import { storyIllustration } from "@/lib/illustrations";
import Link from "next/link";

import type { BlogPostMeta } from "@/lib/blogs/types";
import { TextLink } from "@/components/landing/store";

export function BlogCard({
  post,
  featured = false,
}: {
  post: BlogPostMeta;
  index?: number;
  featured?: boolean;
}) {
  const illustration = storyIllustration(post.title);

  if (featured) {
    return (
      <article className="overflow-hidden rounded-2xl bg-mdx-surface ring-1 ring-mdx-hairline">
        <Link href={`/blog/${post.slug}`} className="block">
          <MusicIllustration kind={illustration} />
        </Link>
        <div className="px-6 py-8 md:px-8 md:py-10">
          <p className="text-[13px] text-mdx-muted">{post.category}</p>
          <h2
            className="mdx-display mt-3 max-w-3xl text-mdx-ink"
            style={{ fontSize: "clamp(1.6rem, 3vw, 2.3rem)" }}
          >
            <Link href={`/blog/${post.slug}`}>{post.title}</Link>
          </h2>
          <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-mdx-muted">
            {post.subtitle ?? post.excerpt}
          </p>
          <p className="mt-5 text-[13px] text-mdx-muted">By {post.author}</p>
          <TextLink href={`/blog/${post.slug}`} className="mt-6">
            Read
          </TextLink>
        </div>
      </article>
    );
  }

  return (
    <article className="flex h-full flex-col overflow-hidden rounded-2xl bg-mdx-surface ring-1 ring-mdx-hairline">
      <Link href={`/blog/${post.slug}`} className="block overflow-hidden">
        <MusicIllustration kind={illustration} />
      </Link>
      <div className="flex flex-1 flex-col p-6">
        <p className="text-[13px] text-mdx-muted">{post.category}</p>
        <h2 className="mdx-display mt-3 text-[22px] text-mdx-ink">
          <Link href={`/blog/${post.slug}`}>{post.title}</Link>
        </h2>
        <p className="mt-3 line-clamp-3 flex-1 text-[14px] leading-relaxed text-mdx-muted">
          {post.excerpt}
        </p>
        <div className="mt-6 flex items-center justify-between gap-4">
          <p className="text-[13px] text-mdx-muted">By {post.author}</p>
          <TextLink href={`/blog/${post.slug}`}>Read</TextLink>
        </div>
      </div>
    </article>
  );
}
