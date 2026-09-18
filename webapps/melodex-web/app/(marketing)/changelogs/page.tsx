import { Footer } from "@/components/landing";
import { Changelog1 } from "@/components/ui/changelog-1";
import { getChangelogEntries } from "@/lib/changelogs";
import { createPageMetadata } from "@/lib/seo";

export const metadata = createPageMetadata({
  title: "Product Changelog",
  description:
    "Release notes for Melodex Studio, including editable music generation, MIDI tools, arrangement, playback, mixing, import, export, and desktop updates.",
  path: "/changelogs",
});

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
