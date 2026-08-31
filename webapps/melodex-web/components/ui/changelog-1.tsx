"use client";

import {
  ArrowUpRight,
  AudioLines,
  BrainCircuit,
  ChevronDown,
  Download,
  FastForward,
  FolderOpen,
  Gauge,
  Layers,
  Monitor,
  Music,
  PenLine,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Volume2,
  WandSparkles,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type ChangelogListItem = {
  text: string;
  children?: string[];
};

export type ChangelogSection = {
  title: string;
  icon?: string;
  items: ChangelogListItem[];
};

const sectionIcons: Record<string, LucideIcon> = {
  sparkles: Sparkles,
  "brain-circuit": BrainCircuit,
  "wand-sparkles": WandSparkles,
  music: Music,
  "fast-forward": FastForward,
  "pen-line": PenLine,
  "audio-lines": AudioLines,
  layers: Layers,
  "volume-2": Volume2,
  "sliders-horizontal": SlidersHorizontal,
  upload: Upload,
  download: Download,
  "folder-open": FolderOpen,
  "shield-check": ShieldCheck,
  monitor: Monitor,
  gauge: Gauge,
};

export type ChangelogClosing = {
  title: string;
  paragraphs: string[];
};

export type ChangelogEntry = {
  version: string;
  date: string;
  title: string;
  description: string;
  paragraphs?: string[];
  items?: string[];
  sections?: ChangelogSection[];
  closing?: ChangelogClosing;
  image?: string;
  button?: {
    url: string;
    text: string;
  };
};

export interface Changelog1Props {
  title?: string;
  description?: string;
  entries?: ChangelogEntry[];
  className?: string;
}

export const defaultEntries: ChangelogEntry[] = [
  {
    version: "Version 1.3.0",
    date: "15 November 2024",
    title: "Enhanced Analytics Dashboard",
    description:
      "We've completely redesigned our analytics dashboard to provide deeper insights and improved visualizations of your data.",
    items: [
      "Interactive data visualizations with real-time updates",
      "Customizable dashboard widgets",
      "Export analytics in multiple formats (CSV, PDF, Excel)",
      "New reporting templates for common use cases",
      "Improved data filtering and segmentation options",
    ],
    image:
      "https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1600&q=80",
    button: {
      url: "https://shadcnblocks.com",
      text: "Learn more",
    },
  },
];

function EntryButton({
  button,
}: {
  button: NonNullable<ChangelogEntry["button"]>;
}) {
  const isExternal = /^https?:\/\//i.test(button.url);
  const content = (
    <>
      {button.text} <ArrowUpRight className="h-4 w-4" />
    </>
  );

  return (
    <Button variant="link" className="mt-4 self-end" asChild>
      {isExternal ? (
        <a href={button.url} target="_blank" rel="noreferrer">
          {content}
        </a>
      ) : (
        <Link href={button.url}>{content}</Link>
      )}
    </Button>
  );
}

function EntryImage({ src, alt }: { src: string; alt: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      className="mt-8 w-full rounded-lg border border-mdx-border object-cover"
    />
  );
}

function SectionHeading({
  title,
  icon,
}: {
  title: string;
  icon?: string;
}) {
  const Icon = icon ? sectionIcons[icon] : undefined;

  return (
    <h3 className="flex items-center gap-2.5 text-base font-semibold text-foreground md:text-lg">
      {Icon ? (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-md border border-mdx-border bg-mdx-bg-subtle text-mdx-accent">
          <Icon className="size-4" aria-hidden />
        </span>
      ) : null}
      {title}
    </h3>
  );
}

function FeatureList({ items }: { items: ChangelogListItem[] }) {
  return (
    <ul className="mt-3 space-y-1.5 text-sm text-muted-foreground md:text-base">
      {items.map((item) => (
        <li key={item.text} className="ml-4 list-disc">
          {item.text}
          {item.children && item.children.length > 0 ? (
            <ul className="mt-1.5 space-y-1">
              {item.children.map((child) => (
                <li key={child} className="ml-4 list-disc text-mdx-fg-subtle">
                  {child}
                </li>
              ))}
            </ul>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function EntryDetails({ entry }: { entry: ChangelogEntry }) {
  const [open, setOpen] = useState(false);
  const hasSections = Boolean(entry.sections && entry.sections.length > 0);
  const hasItems = Boolean(!hasSections && entry.items && entry.items.length > 0);
  const hasDetails = hasSections || hasItems || Boolean(entry.closing);

  if (!hasDetails) {
    return entry.button ? <EntryButton button={entry.button} /> : null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="mt-6 inline-flex items-center gap-2 self-start text-sm font-medium text-mdx-fg-muted transition-colors duration-[var(--mdx-duration-fast)] hover:text-mdx-fg"
      >
        {open ? "Read less" : "Read more"}
        <ChevronDown
          className={cn(
            "size-4 transition-transform duration-[var(--mdx-duration-base)]",
            open && "rotate-180"
          )}
          aria-hidden
        />
      </button>

      {open ? (
        <>
          {hasSections ? (
            <div className="mt-10 space-y-8">
              {entry.sections?.map((section) => (
                <section key={section.title}>
                  <SectionHeading title={section.title} icon={section.icon} />
                  {section.items.length > 0 ? (
                    <FeatureList items={section.items} />
                  ) : null}
                </section>
              ))}
            </div>
          ) : hasItems ? (
            <ul className="ml-4 mt-4 space-y-1.5 text-sm text-muted-foreground md:text-base">
              {entry.items?.map((item) => (
                <li key={item} className="list-disc">
                  {item}
                </li>
              ))}
            </ul>
          ) : null}

          {entry.closing ? (
            <div className="mt-10 border-t border-mdx-border pt-8">
              <h3 className="mb-3 text-base font-semibold text-foreground md:text-lg">
                {entry.closing.title}
              </h3>
              <div className="space-y-4 text-sm text-muted-foreground md:text-base">
                {entry.closing.paragraphs.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </div>
            </div>
          ) : null}

          {entry.button ? <EntryButton button={entry.button} /> : null}
        </>
      ) : null}
    </>
  );
}

export const Changelog1 = ({
  title = "Changelog",
  description = "Get the latest updates and improvements to our platform.",
  entries = defaultEntries,
  className,
}: Changelog1Props) => {
  return (
    <section
      className={cn("px-[var(--mdx-content-padding)] py-32", className)}
    >
      <div className="mx-auto w-full max-w-[var(--mdx-max-width)]">
        <div className="mx-auto max-w-3xl">
          <h1 className="mb-4 font-serif text-3xl font-normal tracking-tight md:text-5xl">
            {title}
          </h1>
          <p className="mb-6 text-base text-muted-foreground md:text-lg">
            {description}
          </p>
        </div>
        <div className="mx-auto mt-16 max-w-3xl space-y-16 md:mt-24 md:space-y-24">
          {entries.map((entry) => {
            const paragraphs =
              entry.paragraphs && entry.paragraphs.length > 0
                ? entry.paragraphs
                : entry.description
                  ? [entry.description]
                  : [];

            return (
              <article
                key={`${entry.version}-${entry.date}`}
                id={entry.version.toLowerCase().replace(/\s+/g, "-")}
                className="relative flex flex-col gap-4 md:flex-row md:gap-16"
              >
                <div className="top-24 flex h-min w-64 shrink-0 items-center gap-4 md:sticky">
                  <Badge variant="secondary" className="text-xs">
                    {entry.version}
                  </Badge>
                  <span className="text-xs font-medium text-muted-foreground">
                    {entry.date}
                  </span>
                </div>
                <div className="flex min-w-0 flex-col">
                  <h2 className="mb-3 text-lg font-bold leading-tight text-foreground/90 md:text-2xl">
                    {entry.title}
                  </h2>
                  <div className="space-y-4 text-sm text-muted-foreground md:text-base">
                    {paragraphs.map((paragraph) => (
                      <p key={paragraph}>{paragraph}</p>
                    ))}
                  </div>

                  {entry.image ? (
                    <EntryImage src={entry.image} alt={`${entry.version} visual`} />
                  ) : null}

                  <EntryDetails entry={entry} />
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
};
