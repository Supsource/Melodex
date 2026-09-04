"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export function BlogBackButton() {
  return (
    <Link
      href="/blog"
      className="fixed bottom-6 left-6 z-40 inline-flex items-center gap-2 rounded-full bg-[#b28735] px-4 py-2.5 text-[14px] font-medium text-white shadow-[0_12px_28px_rgba(0,0,0,0.2)] hover:bg-[#946b24] sm:bottom-8 sm:left-8"
      aria-label="Back to blog"
    >
      <ArrowLeft className="size-4" />
      <span className="hidden sm:inline">Back to blog</span>
    </Link>
  );
}
