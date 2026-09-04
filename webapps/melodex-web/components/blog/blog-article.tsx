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
            <h2 className="mb-6 mt-16 font-medium tracking-tight text-[#1c2b33] md:text-4xl">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="mb-4 mt-10 text-xl font-medium text-[#1c2b33]">
              {children}
            </h3>
          ),
          p: ({ children }) => (
            <p className="mb-5 text-base leading-8 text-[#5d6c7b]">
              {children}
            </p>
          ),
          strong: ({ children }) => (
            <strong className="font-medium text-[#1c2b33]">{children}</strong>
          ),
          em: ({ children }) => (
            <em className="text-[#5d6c7b] italic">{children}</em>
          ),
          blockquote: ({ children }) => (
            <blockquote className="my-8 border-l-2 border-[#b28735] pl-6 text-lg leading-relaxed text-[#1c2b33]">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="my-12 border-[#dee3e9]" />,
          ul: ({ children }) => (
            <ul className="mb-6 list-disc space-y-2 pl-6 text-[#5d6c7b]">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="mb-6 list-decimal space-y-2 pl-6 text-[#5d6c7b]">
              {children}
            </ol>
          ),
          li: ({ children }) => (
            <li className="leading-7 text-[#5d6c7b]">{children}</li>
          ),
          a: ({ href, children }) => (
            <Link
              href={href ?? "#"}
              className="text-[#b28735] underline-offset-4 hover:underline"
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
                    "block font-mono text-sm leading-6 text-[#1c2b33]",
                    className
                  )}
                >
                  {children}
                </code>
              );
            }

            return (
              <code className="rounded bg-[#f1f4f7] px-1.5 py-0.5 font-mono text-sm text-[#1c2b33]">
                {children}
              </code>
            );
          },
          pre: ({ children }) => (
            <pre className="mb-6 overflow-x-auto rounded-xl border border-[#dee3e9] bg-[#f1f4f7] p-4 text-left">
              {children}
            </pre>
          ),
          table: ({ children }) => (
            <div className="mb-8 mt-6 overflow-x-auto rounded-xl border border-[#dee3e9]">
              <table className="w-full border-collapse text-left text-sm">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-[#f1f4f7]">{children}</thead>
          ),
          tr: ({ children }) => (
            <tr className="border-b border-[#dee3e9] last:border-b-0">
              {children}
            </tr>
          ),
          th: ({ children }) => (
            <th className="px-4 py-3 text-left align-top font-medium text-[#1c2b33]">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="px-4 py-3 align-top leading-6 text-[#5d6c7b]">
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
      <header className="bg-black px-6 pb-12 pt-32 text-center md:px-10 md:pb-16 md:pt-40">
        <div className="mx-auto max-w-[720px]">
          <p className="text-[14px] font-medium tracking-[-0.14px] text-[#b28735]">
            {post.category}
          </p>
          <h1
            className="mt-3 font-medium tracking-tight text-white"
            style={{
              fontSize: "clamp(2.25rem, 5vw, 3.5rem)",
              lineHeight: 1.16,
            }}
          >
            {post.title}
          </h1>
          {post.subtitle ? (
            <p className="mx-auto mt-5 max-w-lg text-[18px] leading-[1.44] text-white/70">
              {post.subtitle}
            </p>
          ) : null}
          <p className="mt-6 text-[14px] text-white/50">By {post.author}</p>
        </div>
      </header>

      <div className="bg-[#f2f0e6] px-6 py-16 md:px-10 md:py-24">
        <div className="mx-auto max-w-3xl">
          <BlogMarkdown content={post.content} />
        </div>
      </div>
    </article>
  );
}
