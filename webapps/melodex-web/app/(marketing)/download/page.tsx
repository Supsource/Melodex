import type { Metadata } from "next";

import { Footer } from "@/components/landing";
import { Download2 } from "@/components/ui/download-02";
import { getDesktopRelease } from "@/lib/desktop-release";

export const metadata: Metadata = {
  title: "Download — Melodex Studio",
  description: "Download Melodex Studio for macOS and Windows.",
};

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
