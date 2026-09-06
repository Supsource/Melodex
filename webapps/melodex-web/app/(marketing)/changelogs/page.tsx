import type { Metadata } from "next";

import { Footer } from "@/components/landing";
import { Changelog1 } from "@/components/ui/changelog-1";
import { getChangelogEntries } from "@/lib/changelogs";

export const metadata: Metadata = {
  title: "Changelogs — Melodex Studio",
  description: "What we shipped in Melodex Studio, in plain words.",
};

export default function ChangelogsPage() {
  const entries = getChangelogEntries();

  return (
    <>
      <main className="flex-1">
        <Changelog1
          title="What's new"
          description="What we shipped, what got faster, and what you can try now."
          entries={entries}
        />
      </main>
      <Footer />
    </>
  );
}
