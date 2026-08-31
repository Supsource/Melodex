import type { ChangelogEntry } from "@/components/ui/changelog-1";

export type ChangelogFrontmatter = {
  version?: string;
  date?: string;
  title?: string;
  image?: string;
  button_url?: string;
  button_text?: string;
};

export type ChangelogFile = ChangelogEntry & {
  slug: string;
  filename: string;
};
