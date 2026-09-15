import { getSiteUrl } from "@/lib/site-url";

export const siteUrl = getSiteUrl();

export const productDescription =
  "Melodex Studio is an AI music creation app for turning prompts into editable songs, MIDI, stems, and multitrack arrangements on Mac and Windows.";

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

export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }}
    />
  );
}
