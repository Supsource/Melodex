import Image from "next/image";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import type { BlogPost } from "@/lib/blogs/types";
import { cn } from "@/lib/utils";

export function BlogMarkdown({ content }: { content: string }) {
  return (
    <div className="blog-prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h1 className="sr-only">{children}</h1>
          ),
          h2: ({ children }) => (
            <h2 className="mb-6 mt-16 font-medium tracking-tight text-mdx-ink md:text-4xl">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="mb-4 mt-10 text-xl font-medium text-mdx-ink">
              {children}
            </h3>
          ),
          p: ({ children }) => (
            <p className="mb-5 text-base leading-8 text-mdx-muted">
              {children}
            </p>
          ),
          strong: ({ children }) => (
            <strong className="font-medium text-mdx-ink">{children}</strong>
          ),
          em: ({ children }) => (
            <em className="text-mdx-muted italic">{children}</em>
          ),
          blockquote: ({ children }) => (
            <blockquote className="my-8 border-l-2 border-mdx-link pl-6 text-lg leading-relaxed text-mdx-ink">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="my-12 border-mdx-hairline" />,
          ul: ({ children }) => (
            <ul className="mb-6 list-disc space-y-2 pl-6 text-mdx-muted">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="mb-6 list-decimal space-y-2 pl-6 text-mdx-muted">
              {children}
            </ol>
          ),
          li: ({ children }) => (
            <li className="leading-7 text-mdx-muted">{children}</li>
          ),
          a: ({ href, children }) => (
            <Link
              href={href ?? "#"}
              className="text-mdx-link underline-offset-4 hover:underline"
            >
              {children}
            </Link>
          ),
          code: ({ className, children }) => {
            const isBlock = className?.includes("language-");

            if (isBlock) {
              return (
                <code
                  className={cn(
                    "block font-mono text-sm leading-6 text-mdx-ink",
                    className
                  )}
                >
                  {children}
                </code>
              );
            }

            return (
              <code className="rounded bg-mdx-surface px-1.5 py-0.5 font-mono text-sm text-mdx-ink">
                {children}
              </code>
            );
          },
          pre: ({ children }) => (
            <pre className="mb-6 overflow-x-auto rounded-xl border border-mdx-hairline bg-mdx-surface p-4 text-left">
              {children}
            </pre>
          ),
          table: ({ children }) => (
            <div className="mb-8 mt-6 overflow-x-auto rounded-xl border border-mdx-hairline">
              <table className="w-full border-collapse text-left text-sm">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-mdx-surface">{children}</thead>
          ),
          tr: ({ children }) => (
            <tr className="border-b border-mdx-hairline last:border-b-0">
              {children}
            </tr>
          ),
          th: ({ children }) => (
            <th className="px-4 py-3 text-left align-top font-medium text-mdx-ink">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="px-4 py-3 align-top leading-6 text-mdx-muted">
              {children}
            </td>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

export function BlogArticle({ post }: { post: BlogPost }) {
  return (
    <article className="bg-mdx-canvas">
      <header className="px-5 pb-10 pt-24 md:px-6 md:pb-12 md:pt-32">
        <div className="mx-auto max-w-[720px]">
          <nav aria-label="Breadcrumb" className="mb-8">
            <ol className="flex flex-wrap items-center gap-2 text-[13px] text-mdx-muted">
              <li><Link href="/" className="hover:text-mdx-ink">Home</Link></li>
              <li aria-hidden>/</li>
              <li><Link href="/blog" className="hover:text-mdx-ink">Blog</Link></li>
              <li aria-hidden>/</li>
              <li aria-current="page" className="max-w-[28ch] truncate text-mdx-ink">{post.title}</li>
            </ol>
          </nav>
          <p className="text-[13px] text-mdx-muted">{post.category}</p>
          <h1
            className="mdx-display mt-3 text-mdx-ink"
            style={{ fontSize: "clamp(2.25rem, 5vw, 3.5rem)" }}
          >
            {post.title}
          </h1>
          {post.subtitle ? (
            <p className="mt-5 max-w-lg text-[16px] leading-relaxed text-mdx-muted">
              {post.subtitle}
            </p>
          ) : null}
          <p className="mt-6 text-[13px] text-mdx-muted">
            By {post.author}
            {post.publishedLabel ? ` · ${post.publishedLabel}` : ""}
          </p>
        </div>
      </header>

      {post.coverImage ? (
        <div className="px-5 pb-4 md:px-6 md:pb-8">
          <div className="mx-auto max-w-[1120px] overflow-hidden rounded-2xl bg-mdx-surface ring-1 ring-mdx-hairline">
            <Image
              src={post.coverImage}
              alt={post.coverAlt ?? ""}
              width={1672}
              height={941}
              className="h-auto w-full"
              sizes="(min-width: 1120px) 1120px, 100vw"
              priority
            />
          </div>
        </div>
      ) : null}

      <div className="px-5 py-12 md:px-6 md:py-16">
        <div className="mx-auto max-w-3xl">
          <BlogMarkdown content={post.content} />
        </div>
      </div>
    </article>
  );
}
