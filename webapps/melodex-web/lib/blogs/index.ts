import fs from "fs";
import path from "path";

import type { BlogPost, BlogPostMeta } from "./types";

const BLOGS_DIR = path.join(process.cwd(), "public/blogs");

function filenameToSlug(filename: string): string {
  const base = filename.replace(/\.md$/i, "");
  const withoutPrefix = base.replace(/^\d+\.\s*/, "");
  return withoutPrefix.trim().toLowerCase().replace(/\s+/g, "-");
}

function getBlogBody(content: string): string {
  const separator = "\n---\n";
  const separatorIndex = content.indexOf(separator);

  if (separatorIndex !== -1) {
    return content.slice(separatorIndex + separator.length).trim();
  }

  return content;
}

function parseBlogMeta(content: string, slug: string, filename: string): BlogPostMeta {
  const lines = content.split("\n");

  const title =
    lines.find((line) => line.startsWith("# "))?.slice(2).trim() ?? slug;

  const subtitle =
    lines.find((line) => line.startsWith("### "))?.slice(4).trim() ?? null;

  const bylineMatch = content.match(
    /\*\*By\s+(.+?)(?:,\s+((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4}))?\*\*/i
  );
  const author = bylineMatch?.[1]?.trim() ?? "Melodex Studio";
  const publishedLabel = bylineMatch?.[2]?.trim() ?? null;

  const excerpt = extractExcerpt(content);

  const category = extractMeta(content, "category") ?? inferCategory(title, content);

  return {
    slug,
    title,
    subtitle,
    author,
    publishedLabel,
    excerpt,
    category,
    filename,
    seoTitle: extractMeta(content, "seo-title"),
    metaDescription: extractMeta(content, "meta-description"),
    coverImage: extractMeta(content, "cover-image"),
    coverAlt: extractMeta(content, "cover-alt"),
    publishedAt: extractMeta(content, "published-at"),
  };
}

function extractMeta(content: string, key: string): string | null {
  const match = content.match(new RegExp(`<!--\\s*${key}:\\s*(.*?)\\s*-->`, "i"));
  return match?.[1]?.trim() || null;
}

function extractExcerpt(content: string): string {
  const visibleContent = content.replace(/<!--[\s\S]*?-->/g, "");
  const paragraphs = visibleContent
    .split("\n\n")
    .map((block) => block.trim())
    .filter(
      (block) =>
        block.length > 0 &&
        !block.startsWith("#") &&
        !block.startsWith("---") &&
        !block.startsWith(">") &&
        !block.startsWith("**By ")
    );

  const excerpt = paragraphs[0] ?? "";
  return excerpt.length > 220 ? `${excerpt.slice(0, 217)}...` : excerpt;
}

function inferCategory(title: string, content: string): string {
  const haystack = `${title} ${content.slice(0, 500)}`.toLowerCase();

  if (haystack.includes("tutorial") || haystack.includes("how to")) {
    return "Tutorials";
  }

  if (haystack.includes("case study")) {
    return "Case studies";
  }

  return "Product updates";
}

function listMarkdownFiles(): string[] {
  if (!fs.existsSync(BLOGS_DIR)) {
    return [];
  }

  return fs
    .readdirSync(BLOGS_DIR)
    .filter((file) => file.toLowerCase().endsWith(".md"))
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
}

export function getAllBlogPosts(): BlogPostMeta[] {
  return listMarkdownFiles().map((filename) => {
    const slug = filenameToSlug(filename);
    const content = fs.readFileSync(path.join(BLOGS_DIR, filename), "utf-8");
    return parseBlogMeta(content, slug, filename);
  });
}

export function getBlogPost(slug: string): BlogPost | null {
  const filename = listMarkdownFiles().find(
    (file) => filenameToSlug(file) === slug
  );

  if (!filename) {
    return null;
  }

  const content = fs.readFileSync(path.join(BLOGS_DIR, filename), "utf-8");
  return {
    ...parseBlogMeta(content, slug, filename),
    content: getBlogBody(content),
  };
}

export function getBlogSlugs(): string[] {
  return listMarkdownFiles().map(filenameToSlug);
}
