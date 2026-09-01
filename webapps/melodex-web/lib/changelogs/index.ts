import fs from "fs";
import path from "path";

import type {
  ChangelogClosing,
  ChangelogEntry,
  ChangelogListItem,
  ChangelogSection,
} from "@/components/ui/changelog-1";

import type { ChangelogFile, ChangelogFrontmatter } from "./types";

const CHANGELOGS_DIR = path.join(process.cwd(), "public/changelogs");
const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"]);

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/_(.+?)_/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .trim();
}

function parseFrontmatter(content: string): {
  meta: ChangelogFrontmatter;
  body: string;
} {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);

  if (!match) {
    return { meta: {}, body: content.trim() };
  }

  const looksLikeYaml = match[1]
    .split("\n")
    .every((line) => !line.trim() || /^[\w-]+\s*:/.test(line));

  if (!looksLikeYaml) {
    return { meta: {}, body: content.trim() };
  }

  const meta: ChangelogFrontmatter = {};

  for (const line of match[1].split("\n")) {
    const separatorIndex = line.indexOf(":");
    if (separatorIndex === -1) continue;

    const key = line.slice(0, separatorIndex).trim() as keyof ChangelogFrontmatter;
    const value = line.slice(separatorIndex + 1).trim();
    if (key && value) {
      meta[key] = value;
    }
  }

  return { meta, body: match[2].trim() };
}

function listDepth(leadingWhitespace: string): number {
  return Math.floor(leadingWhitespace.replace(/\t/g, "  ").length / 2);
}

function parseListLine(line: string): { depth: number; text: string } | null {
  const match = line.match(/^(\s*)[-*]\s+(.+)$/);
  if (!match) return null;
  return {
    depth: listDepth(match[1]),
    text: stripInlineMarkdown(match[2]),
  };
}

function extractVersionLabel(value: string): string {
  const match = value.match(/v?\d+\.\d+(?:\.\d+)?/i);
  if (!match) return value;
  const version = match[0].replace(/^v/i, "");
  return `Version ${version}`;
}

function parseReleaseNotes(body: string): {
  title?: string;
  date?: string;
  paragraphs: string[];
  sections: ChangelogSection[];
  items: string[];
  closing?: ChangelogClosing;
} {
  const lines = body.split("\n");
  let title: string | undefined;
  let date: string | undefined;
  const paragraphs: string[] = [];
  const sections: ChangelogSection[] = [];
  const closingParagraphs: string[] = [];
  let closingTitle: string | undefined;
  let currentSection: ChangelogSection | null = null;
  let seenFeatureHeading = false;
  let inClosing = false;
  let paragraphBuffer: string[] = [];

  const flushParagraph = () => {
    const text = stripInlineMarkdown(paragraphBuffer.join(" "));
    paragraphBuffer = [];
    if (!text) return;
    if (inClosing) {
      closingParagraphs.push(text);
    } else if (!seenFeatureHeading) {
      paragraphs.push(text);
    }
  };

  const pushItem = (item: ChangelogListItem) => {
    if (!currentSection) return;
    currentSection.items.push(item);
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (!trimmed || trimmed === "---") {
      flushParagraph();
      continue;
    }

    if (trimmed.startsWith("# ")) {
      flushParagraph();
      const heading = stripInlineMarkdown(trimmed.slice(2));
      if (!title) {
        title = heading;
        continue;
      }
      inClosing = true;
      seenFeatureHeading = true;
      currentSection = null;
      closingTitle = heading;
      continue;
    }

    if (trimmed.startsWith("## ")) {
      flushParagraph();
      seenFeatureHeading = true;
      inClosing = false;
      const heading = stripInlineMarkdown(trimmed.slice(3));
      const iconMatch = heading.match(/^\[([a-z0-9-]+)\]\s+(.+)$/i);
      currentSection = {
        title: iconMatch ? iconMatch[2] : heading,
        icon: iconMatch ? iconMatch[1].toLowerCase() : undefined,
        items: [],
      };
      sections.push(currentSection);
      continue;
    }

    const listLine = parseListLine(rawLine);
    if (listLine) {
      flushParagraph();
      if (listLine.depth > 0 && currentSection && currentSection.items.length > 0) {
        const parent = currentSection.items[currentSection.items.length - 1];
        parent.children = [...(parent.children ?? []), listLine.text];
      } else {
        pushItem({ text: listLine.text });
      }
      continue;
    }

    if (
      !date &&
      !seenFeatureHeading &&
      /^\*?\*?(\d{1,2}\s+\w+\s+\d{4})/.test(trimmed)
    ) {
      const match = stripInlineMarkdown(trimmed).match(
        /^(\d{1,2}\s+\w+\s+\d{4})(?:\s*[·•\-—]\s*(.*))?$/
      );
      if (match) {
        date = match[1];
        continue;
      }
    }

    paragraphBuffer.push(trimmed);
  }

  flushParagraph();

  const items = sections.flatMap((section) =>
    section.items.map((item) => item.text)
  );

  return {
    title,
    date,
    paragraphs,
    sections,
    items,
    closing: closingTitle
      ? { title: closingTitle, paragraphs: closingParagraphs }
      : undefined,
  };
}

function compareVersions(a: string, b: string): number {
  const parse = (value: string) =>
    value
      .toLowerCase()
      .replace(/^v/, "")
      .split(".")
      .map((part) => Number.parseInt(part.replace(/\D/g, ""), 10) || 0);

  const left = parse(a);
  const right = parse(b);
  const length = Math.max(left.length, right.length);

  for (let i = 0; i < length; i += 1) {
    const delta = (right[i] ?? 0) - (left[i] ?? 0);
    if (delta !== 0) return delta;
  }

  return 0;
}

function publicAssetPath(...segments: string[]): string {
  return `/changelogs/${segments.join("/")}`;
}

function findMarkdownFile(dirPath: string, folderName: string): string | null {
  const files = fs
    .readdirSync(dirPath)
    .filter((file) => file.toLowerCase().endsWith(".md"));

  if (files.length === 0) return null;

  return (
    files.find((file) => file.replace(/\.md$/i, "") === folderName) ?? files[0]
  );
}

function findImageFile(dirPath: string): string | null {
  const files = fs.readdirSync(dirPath).filter((file) => {
    const ext = path.extname(file).toLowerCase();
    return IMAGE_EXTENSIONS.has(ext);
  });

  return files[0] ?? null;
}

function toEntry(
  slug: string,
  filename: string,
  content: string,
  image?: string
): ChangelogFile {
  const { meta, body } = parseFrontmatter(content);
  const parsed = parseReleaseNotes(body);

  const entry: ChangelogEntry = {
    version: meta.version ?? extractVersionLabel(slug),
    date: meta.date ?? parsed.date ?? "",
    title: meta.title ?? parsed.title ?? slug,
    description: parsed.paragraphs.join("\n\n"),
    paragraphs: parsed.paragraphs.length > 0 ? parsed.paragraphs : undefined,
    items: parsed.items.length > 0 ? parsed.items : undefined,
    sections: parsed.sections.length > 0 ? parsed.sections : undefined,
    closing: parsed.closing,
    image: meta.image ?? image,
  };

  if (meta.button_url && meta.button_text) {
    entry.button = {
      url: meta.button_url,
      text: meta.button_text,
    };
  }

  return {
    ...entry,
    slug,
    filename,
  };
}

function listVersionFolders(): string[] {
  if (!fs.existsSync(CHANGELOGS_DIR)) {
    return [];
  }

  return fs
    .readdirSync(CHANGELOGS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort((a, b) => compareVersions(a, b));
}

export function getChangelogEntries(): ChangelogEntry[] {
  return listVersionFolders().flatMap((folderName) => {
    const dirPath = path.join(CHANGELOGS_DIR, folderName);
    const markdownFile = findMarkdownFile(dirPath, folderName);

    if (!markdownFile) {
      return [];
    }

    const content = fs.readFileSync(path.join(dirPath, markdownFile), "utf-8");
    const imageFile = findImageFile(dirPath);

    return [
      toEntry(
        folderName,
        `${folderName}/${markdownFile}`,
        content,
        imageFile ? publicAssetPath(folderName, imageFile) : undefined
      ),
    ];
  });
}

export function getChangelogSlugs(): string[] {
  return listVersionFolders();
}
