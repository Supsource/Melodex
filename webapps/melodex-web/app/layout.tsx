import type { Metadata } from "next";
import { Geist_Mono, Instrument_Serif, Inter } from "next/font/google";

import {
  defaultOgImage,
  productDescription,
  siteName,
  siteUrl,
} from "@/lib/seo";

import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const instrumentSerif = Instrument_Serif({
  variable: "--font-instrument-serif",
  subsets: ["latin"],
  weight: "400",
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  applicationName: siteName,
  title: {
    default: "AI-Native DAW for Editable Music | Melodex Studio",
    template: "%s | Melodex Studio",
  },
  description: productDescription,
  alternates: {
    canonical: "/",
  },
  icons: {
    icon: [
      { url: "/brand/favicon-48.png", sizes: "48x48", type: "image/png" },
      { url: "/brand/favicon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [{ url: "/brand/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    type: "website",
    url: "/",
    siteName,
    title: "AI-Native DAW for Editable Music | Melodex Studio",
    description: productDescription,
    images: [{ url: defaultOgImage, alt: "Melodex Studio editable multitrack music workspace" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "AI-Native DAW for Editable Music | Melodex Studio",
    description: productDescription,
    images: [defaultOgImage],
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${instrumentSerif.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-mdx-canvas text-mdx-ink">
        {children}
      </body>
    </html>
  );
}
