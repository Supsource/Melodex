import type { MetadataRoute } from "next";

import { comparePages } from "@/lib/compare/data";
import { getAllBlogPosts } from "@/lib/blogs";
import { productFeatures } from "@/lib/content/product-features";
import { absoluteUrl } from "@/lib/seo";

const marketingRoutes = [
  "",
  "/product",
  "/download",
  "/pricing",
  "/about",
  "/blog",
  "/changelogs",
  "/contact",
  "/privacy",
  "/terms",
] as const;

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();

  return [
    ...marketingRoutes.map((route) => ({
      url: absoluteUrl(route || "/"),
      lastModified: now,
      changeFrequency: route === "" ? ("weekly" as const) : ("monthly" as const),
      priority: route === "" ? 1 : 0.7,
    })),
    ...comparePages.map((page) => ({
      url: absoluteUrl(`/compare/${page.slug}`),
      lastModified: now,
      changeFrequency: "monthly" as const,
      priority: 0.8,
    })),
    ...productFeatures.map((feature) => ({
      url: absoluteUrl(`/product/${feature.slug}`),
      lastModified: now,
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
    ...getAllBlogPosts().map((post) => ({
      url: absoluteUrl(`/blog/${post.slug}`),
      lastModified: now,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
  ];
}
