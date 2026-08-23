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
            <h1 className="mb-8 text-center font-serif text-4xl font-normal tracking-tight text-mdx-fg md:text-5xl">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="mb-6 mt-16 text-center font-serif text-3xl font-normal tracking-tight text-mdx-fg md:text-4xl">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="mb-4 mt-10 text-center text-xl font-medium text-mdx-fg">
              {children}
            </h3>
          ),
          p: ({ children }) => (
            <p className="mb-5 text-base leading-8 text-mdx-fg-muted">
              {children}
            </p>
          ),
          strong: ({ children }) => (
            <strong className="font-medium text-mdx-fg">{children}</strong>
          ),
          em: ({ children }) => (
            <em className="text-mdx-fg-muted italic">{children}</em>
          ),
          blockquote: ({ children }) => (
            <blockquote className="my-8 border-l-2 border-mdx-accent pl-6 text-lg leading-relaxed text-mdx-fg">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="my-12 border-mdx-border" />,
          ul: ({ children }) => (
            <ul className="mb-6 list-disc space-y-2 pl-6 text-mdx-fg-muted">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="mb-6 list-decimal space-y-2 pl-6 text-mdx-fg-muted">
              {children}
            </ol>
          ),
          li: ({ children }) => (
            <li className="leading-7 text-mdx-fg-muted">{children}</li>
          ),
          a: ({ href, children }) => (
            <Link
              href={href ?? "#"}
              className="text-mdx-accent underline-offset-4 hover:underline"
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
                    "block font-mono text-sm leading-6 text-mdx-fg",
                    className
                  )}
                >
                  {children}
                </code>
              );
            }

            return (
              <code className="rounded bg-mdx-bg-subtle px-1.5 py-0.5 font-mono text-sm text-mdx-fg">
                {children}
              </code>
            );
          },
          pre: ({ children }) => (
            <pre className="mb-6 overflow-x-auto rounded-xl border border-mdx-border bg-mdx-bg-subtle p-4 text-left">
              {children}
            </pre>
          ),
          table: ({ children }) => (
            <div className="mb-8 mt-6 overflow-x-auto rounded-xl border border-mdx-border">
              <table className="w-full border-collapse text-left text-sm">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-mdx-bg-subtle">{children}</thead>
          ),
          tr: ({ children }) => (
            <tr className="border-b border-mdx-border last:border-b-0">
              {children}
            </tr>
          ),
          th: ({ children }) => (
            <th className="px-4 py-3 text-left align-top font-medium text-mdx-fg">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="px-4 py-3 align-top leading-6 text-mdx-fg-muted">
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
    <article>
      <header className="mb-12 border-b border-mdx-border pb-10 text-center">
        <p className="text-xs uppercase tracking-[0.18em] text-mdx-accent">
          {post.category}
        </p>
        <h1 className="mt-4 font-serif text-4xl font-normal tracking-tight text-mdx-fg md:text-6xl">
          {post.title}
        </h1>
        {post.subtitle ? (
          <p className="mx-auto mt-5 max-w-3xl text-lg leading-relaxed text-mdx-fg-muted md:text-xl">
            {post.subtitle}
          </p>
        ) : null}
        <p className="mt-6 text-sm text-mdx-fg-subtle">By {post.author}</p>
      </header>

      <BlogMarkdown content={post.content} />
    </article>
  );
}
