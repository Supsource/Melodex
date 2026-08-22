import type { Metadata } from "next";

import { Footer } from "@/components/landing";
import { Download2 } from "@/components/ui/download-02";

export const metadata: Metadata = {
  title: "Download — Melodex Studio",
  description: "Download Melodex Studio for macOS, Windows, and Linux.",
};

export default function DownloadPage() {
  return (
    <>
      <main className="flex-1">
        <Download2 />
      </main>
      <Footer />
    </>
  );
}
