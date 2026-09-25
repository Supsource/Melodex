import { Footer } from "@/components/landing";
import { Download2 } from "@/components/ui/download-02";
import { getDesktopRelease } from "@/lib/desktop-release";
import { createPageMetadata } from "@/lib/seo";

export const metadata = createPageMetadata({
  title: "AI Music Studio for Mac and Windows",
  description:
    "Download Melodex Studio for macOS or Windows. Create editable multitrack music projects, work with MIDI, and export mixes, stems, or MIDI.",
  path: "/download",
});

export default function DownloadPage() {
  const release = getDesktopRelease();

  return (
    <>
      <main className="flex-1">
        <Download2 release={release} />
      </main>
      <Footer />
    </>
  );
}
