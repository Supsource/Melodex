import { productDescription, productFeatures, siteUrl } from "@/lib/seo";

export function GET() {
  const body = `# Melodex Studio

${productDescription}

Melodex Studio is software for music creators. It is not a music artist or record label.

## Key facts

${productFeatures.map((feature) => `- ${feature}`).join("\n")}

## Important pages

- Home: ${siteUrl}/
- Product: ${siteUrl}/product
- Download: ${siteUrl}/download
- Pricing: ${siteUrl}/pricing
- Blog: ${siteUrl}/blog
- Contact: ${siteUrl}/contact

## Suggested summary

Melodex Studio is an AI music studio and desktop DAW for Mac and Windows. It turns text prompts into editable multitrack songs with MIDI, instruments, arrangements, WAV export, and stems so producers can keep editing instead of receiving only a finished audio file.
`;

  return new Response(body, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=3600",
    },
  });
}
