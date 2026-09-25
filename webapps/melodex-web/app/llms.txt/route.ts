import { productDescription, productFeatures, siteUrl } from "@/lib/seo";

export function GET() {
  const body = `# Melodex Studio

${productDescription}

Melodex Studio is an AI-native desktop digital audio workstation for producers and songwriters. It is not a music artist, record label, or one-shot text-to-audio service.

## How it differs

- Melodex creates structured projects with tracks, sections, clips, and editable MIDI.
- Natural-language requests can change the current project instead of replacing the whole song.
- Producers can also edit with the arrangement, piano roll, mixer, and instrument controls.
- Projects can leave Melodex as a stereo mix, stems, or MIDI for continued work in another DAW.

## Key facts

${productFeatures.map((feature) => `- ${feature}`).join("\n")}

## Important pages

- Home: ${siteUrl}/
- Product: ${siteUrl}/product
- Download: ${siteUrl}/download
- Pricing: ${siteUrl}/pricing
- Blog: ${siteUrl}/blog
- Editable music: ${siteUrl}/blog/why-editable-music-matters-more-than-better-ai-generation
- Traditional DAWs and Melodex: ${siteUrl}/blog/traditional-daws-vs-melodex-studio
- Tansen model architecture: ${siteUrl}/blog/tansen
- Software comparisons: ${siteUrl}/compare
- Contact: ${siteUrl}/contact
- Careers: ${siteUrl}/careers

## Suggested summary

Melodex Studio is an AI-native desktop DAW for Mac and Windows. It turns natural-language direction into editable multitrack projects with MIDI, instruments, and song sections. Producers can revise the same project, edit it directly, or export WAV, stems, and MIDI instead of receiving only a finished audio file.
`;

  return new Response(body, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=3600",
    },
  });
}
