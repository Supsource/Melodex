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
                "mb-6 mt-16 font-medium tracking-tight text-[#1c2b33]",
                legal ? "text-2xl md:text-3xl" : "text-3xl md:text-4xl"
              )}
            >
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="mb-3 mt-10 text-lg font-medium text-[#1c2b33] md:text-xl">
              {children}
            </h3>
          ),
          h4: ({ children }) => (
            <h4 className="mb-2 mt-8 text-sm font-medium uppercase tracking-[0.12em] text-[#b28735]">
              {children}
            </h4>
          ),
          p: ({ children }) => (
            <p
              className={cn(
                "mb-5 leading-8 text-[#5d6c7b]",
                legal ? "text-[0.95rem] md:text-base" : "text-base"
              )}
            >
              {children}
            </p>
          ),
          strong: ({ children }) => (
            <strong className="font-medium text-[#1c2b33]">{children}</strong>
          ),
          em: ({ children }) => (
            <em className="italic text-[#5d6c7b]">{children}</em>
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
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
