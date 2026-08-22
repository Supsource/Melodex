import Link from "next/link";
import { ArrowRight } from "lucide-react";

import type { BlogPostMeta } from "@/lib/blogs/types";

export function BlogCard({ post }: { post: BlogPostMeta }) {
  return (
    <article className="group rounded-2xl border border-mdx-border bg-mdx-bg-elevated/50 p-8 transition-colors hover:border-mdx-border-strong hover:bg-mdx-bg-elevated">
      <div className="mb-4 flex items-center gap-3 text-xs uppercase tracking-[0.18em] text-mdx-accent">
        <span>{post.category}</span>
      </div>

      <h2 className="font-serif text-2xl font-normal tracking-tight text-mdx-fg transition-colors group-hover:text-mdx-accent sm:text-3xl">
        <Link href={`/blog/${post.slug}`} className="outline-none">
          {post.title}
        </Link>
      </h2>

      {post.subtitle ? (
        <p className="mt-3 text-base leading-relaxed text-mdx-fg-muted">
          {post.subtitle}
        </p>
      ) : null}

      <p className="mt-5 line-clamp-3 text-sm leading-relaxed text-mdx-fg-subtle">
        {post.excerpt}
      </p>

      <div className="mt-8 flex items-center justify-between gap-4 border-t border-mdx-border pt-6">
        <p className="text-sm text-mdx-fg-muted">By {post.author}</p>
        <Link
          href={`/blog/${post.slug}`}
          className="inline-flex items-center gap-2 text-sm font-medium text-mdx-fg transition-colors hover:text-mdx-accent"
        >
          Read article
          <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
        </Link>
      </div>
    </article>
  );
}
