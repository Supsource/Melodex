"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export function BlogBackButton() {
  return (
    <Link
      href="/blog"
      className="fixed bottom-6 left-6 z-40 inline-flex items-center gap-2 rounded-full bg-mdx-ink px-4 py-2 text-[13px] text-mdx-canvas shadow-mdx-float transition-colors hover:bg-mdx-accent hover:text-white sm:bottom-8 sm:left-8"
      aria-label="Back to blog"
    >
      <ArrowLeft className="size-4" />
      <span className="hidden sm:inline">Back to blog</span>
    </Link>
  );
}
