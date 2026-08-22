"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export function BlogBackButton() {
  return (
    <Link
      href="/blog"
      className="fixed bottom-6 left-6 z-40 inline-flex items-center gap-2 rounded-full border border-mdx-border bg-mdx-bg-elevated/95 px-4 py-2.5 text-sm font-medium text-mdx-fg shadow-lg backdrop-blur-md transition-colors hover:border-mdx-accent hover:text-mdx-accent sm:bottom-8 sm:left-8"
      aria-label="Back to blog"
    >
      <ArrowLeft className="size-4" />
      <span className="hidden sm:inline">Back to blog</span>
    </Link>
  );
}
