import type { Metadata } from "next";

import { getSiteUrl } from "@/lib/site-url";

export const siteUrl = getSiteUrl();
export const siteName = "Melodex Studio";
export const defaultOgImage = "/brand/og.png";

export const productDescription =
  "Melodex Studio is an AI-native desktop DAW for producers. Create structured multitrack projects with natural language, then edit the MIDI, arrangement, instruments, and mix.";

export const productFeatures = [
  "Prompt-to-song generation",
  "Editable MIDI and piano roll",
  "Multitrack arrangements",
  "WAV, MIDI, and stem export",
  "Mac and Windows desktop app",
  "Commercial-use music exports",
];

export function absoluteUrl(path = "/"): string {
  if (path.startsWith("http://") || path.startsWith("https://")) {
    return path;
  }

  return `${siteUrl}${path.startsWith("/") ? path : `/${path}`}`;
}

type PageMetadataOptions = {
  title: string;
  description: string;
  path: string;
  image?: string;
  imageAlt?: string;
  type?: "website" | "article";
  noIndex?: boolean;
};

export function createPageMetadata({
  title,
  description,
  path,
  image = defaultOgImage,
  imageAlt = `${siteName} AI-native music production studio`,
  type = "website",
  noIndex = false,
}: PageMetadataOptions): Metadata {
  const canonical = path === "/" ? "/" : path.replace(/\/+$/, "");
  const socialTitle = title.includes(siteName) ? title : `${title} | ${siteName}`;

  return {
    title,
    description,
    alternates: noIndex ? { canonical: null } : { canonical },
    robots: noIndex
      ? {
          index: false,
          follow: false,
          googleBot: { index: false, follow: false },
        }
      : { index: true, follow: true },
    openGraph: {
      type,
      url: canonical,
      siteName,
      title: socialTitle,
      description,
      images: [{ url: image, alt: imageAlt }],
    },
    twitter: {
      card: "summary_large_image",
      title: socialTitle,
      description,
      images: [image],
    },
  };
}

export function breadcrumbSchema(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(data).replace(/</g, "\\u003c"),
      }}
    />
  );
}
