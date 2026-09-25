import type { MetadataRoute } from "next";

import { comparePages } from "@/lib/compare/data";
import { getAllBlogPosts } from "@/lib/blogs";
import { careerJobs } from "@/lib/content/careers";
import { productFeatures } from "@/lib/content/product-features";
import { absoluteUrl } from "@/lib/seo";

const marketingRoutes = [
  "",
  "/product",
  "/download",
  "/pricing",
  "/about",
  "/blog",
  "/compare",
  "/changelogs",
  "/contact",
  "/careers",
  "/privacy",
  "/terms",
] as const;

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    ...marketingRoutes.map((route) => ({
      url: absoluteUrl(route || "/"),
      changeFrequency: route === "" ? ("weekly" as const) : ("monthly" as const),
      priority:
        route === ""
          ? 1
          : route === "/product" ||
              route === "/download" ||
              route === "/pricing" ||
              route === "/changelogs" ||
              route === "/blog" ||
              route === "/about" ||
              route === "/careers" ||
              route === "/contact"
            ? 0.9
            : 0.6,
    })),
    ...comparePages.map((page) => ({
      url: absoluteUrl(`/compare/${page.slug}`),
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
    ...careerJobs.map((job) => ({
      url: absoluteUrl(`/careers/${job.slug}`),
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
    ...productFeatures.map((feature) => ({
      url: absoluteUrl(`/product/${feature.slug}`),
      changeFrequency: "monthly" as const,
      priority: 0.8,
    })),
    ...getAllBlogPosts().map((post) => ({
      url: absoluteUrl(`/blog/${post.slug}`),
      ...(post.publishedAt ? { lastModified: new Date(post.publishedAt) } : {}),
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
  ];
}
