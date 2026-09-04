import type { Metadata } from "next";

import { Footer } from "@/components/landing";
import { Changelog1 } from "@/components/ui/changelog-1";
import { getChangelogEntries } from "@/lib/changelogs";

export const metadata: Metadata = {
  title: "Changelogs — Melodex Studio",
  description:
    "Release notes and product updates for Melodex Studio.",
};

export default function ChangelogsPage() {
  const entries = getChangelogEntries();

  return (
    <>
      <main className="flex-1">
        <Changelog1
          title="What's new"
          description="What shipped in Melodex Studio — models, studio, and the file you take with you."
          entries={entries}
        />
      </main>
      <Footer />
    </>
  );
}
