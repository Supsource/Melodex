import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { cn } from "@/lib/utils";

type DocumentProseProps = {
  content: string;
  variant?: "essay" | "legal";
};

export function DocumentProse({
  content,
  variant = "essay",
}: DocumentProseProps) {
  const legal = variant === "legal";

  return (
    <div className={cn("document-prose", legal && "document-prose-legal")}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h2: ({ children }) => (
            <h2
              className={cn(
                "mb-6 mt-16 font-serif font-normal tracking-tight text-mdx-fg",
                legal ? "text-2xl md:text-3xl" : "text-3xl md:text-4xl"
              )}
            >
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="mb-3 mt-10 text-lg font-medium text-mdx-fg md:text-xl">
              {children}
            </h3>
          ),
          h4: ({ children }) => (
            <h4 className="mb-2 mt-8 text-sm font-medium uppercase tracking-[0.12em] text-mdx-accent">
              {children}
            </h4>
          ),
          p: ({ children }) => (
            <p
              className={cn(
                "mb-5 leading-8 text-mdx-fg-muted",
                legal ? "text-[0.95rem] md:text-base" : "text-base"
              )}
            >
              {children}
            </p>
          ),
          strong: ({ children }) => (
            <strong className="font-medium text-mdx-fg">{children}</strong>
          ),
          em: ({ children }) => (
            <em className="italic text-mdx-fg-muted">{children}</em>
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
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
