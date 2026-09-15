import type { Metadata } from "next";
import { Geist_Mono, Instrument_Serif, Inter } from "next/font/google";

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
  title: "Melodex Studio",
  description:
    "Melodex is your studio for turning ideas into music you can edit.",
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/brand/icon.png", type: "image/png" },
    ],
    apple: "/brand/icon.png",
  },
  openGraph: {
    title: "Melodex Studio",
    description:
      "Melodex is your studio for turning ideas into music you can edit.",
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
