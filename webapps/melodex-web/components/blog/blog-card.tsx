import Image from "next/image";
import Link from "next/link";

import type { BlogPostMeta } from "@/lib/blogs/types";
import { TextLink } from "@/components/landing/store";

const STORY_SHOTS = [
  "/product/arrangement.png",
  "/product/copilot.png",
  "/product/piano-roll.png",
  "/product/projects.png",
];

export function BlogCard({
  post,
  index = 0,
  featured = false,
}: {
  post: BlogPostMeta;
  index?: number;
  featured?: boolean;
}) {
  const shot = post.coverImage ?? STORY_SHOTS[index % STORY_SHOTS.length];
  const imageAlt = post.coverImage
    ? (post.coverAlt ?? `Cover image for ${post.title}`)
    : `Melodex Studio project view illustrating ${post.title}`;

  if (featured) {
    return (
      <article className="overflow-hidden rounded-2xl bg-mdx-surface ring-1 ring-mdx-hairline">
        <Link href={`/blog/${post.slug}`} className="block">
          <Image
            src={shot}
            alt={imageAlt}
            width={1672}
            height={941}
            className="aspect-[16/9] h-auto w-full object-cover object-center"
            sizes="(min-width: 1120px) 1120px, 100vw"
            loading="eager"
            fetchPriority="high"
          />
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
        <Image
          src={shot}
          alt={imageAlt}
          width={1672}
          height={941}
          className="aspect-[16/10] h-auto w-full object-cover object-center"
          sizes="(min-width: 1024px) 50vw, 100vw"
        />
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
