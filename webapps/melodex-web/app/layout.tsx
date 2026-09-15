import type { Metadata } from "next";
import { Geist_Mono, Instrument_Serif, Inter } from "next/font/google";

import "./globals.css";

const siteUrl = "https://melodexstudio.com";
const siteDescription =
  "Melodex Studio is an AI music creation app for turning prompts into editable songs, MIDI, stems, and multitrack arrangements on Mac and Windows.";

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
  applicationName: "Melodex Studio",
  title: {
    default: "Melodex Studio | AI Music Studio for Editable Songs",
    template: "%s | Melodex Studio",
  },
  description: siteDescription,
  keywords: [
    "Melodex Studio",
    "AI music studio",
    "AI DAW",
    "AI music generator",
    "MIDI generator",
    "editable AI music",
    "music production software",
  ],
  alternates: {
    canonical: "/",
  },
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/brand/icon.png", type: "image/png" },
    ],
    apple: "/brand/icon.png",
  },
  openGraph: {
    type: "website",
    url: "/",
    siteName: "Melodex Studio",
    title: "Melodex Studio | AI Music Studio for Editable Songs",
    description: siteDescription,
    images: ["/brand/og.png"],
  },
  twitter: {
    card: "summary_large_image",
    title: "Melodex Studio | AI Music Studio for Editable Songs",
    description: siteDescription,
    images: ["/brand/og.png"],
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
