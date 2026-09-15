import Image from "next/image";
import Link from "next/link";

import { PageHero } from "@/components/landing/page-hero";
import { StoreGhost, StorePill } from "@/components/landing/store";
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

export const defaultEntries: ChangelogEntry[] = [];

const BANDS = ["linen", "grey"] as const;
type Band = (typeof BANDS)[number];

function kicker(entry: ChangelogEntry) {
  return [entry.version, entry.date].filter(Boolean).join("  ·  ");
}

function lead(entry: ChangelogEntry) {
  if (entry.paragraphs && entry.paragraphs.length > 0) {
    return entry.paragraphs;
  }
  return entry.description ? [entry.description] : [];
}

function ReleaseImage({
  src,
  alt,
  priority,
}: {
  src: string;
  alt: string;
  priority?: boolean;
}) {
  return (
    <div className="relative mt-10 overflow-hidden rounded-[8px] bg-black shadow-mdx-float">
      <Image
        src={src}
        alt={alt}
        width={2940}
        height={1912}
        className="h-auto w-full object-contain"
        sizes="(min-width: 1440px) 1440px, 100vw"
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : undefined}
      />
    </div>
  );
}

function FeatureGrid({
  sections,
}: {
  sections: ChangelogSection[];
}) {
  return (
    <div className="mt-14 grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
      {sections.map((section) => (
        <div key={section.title}>
          <h3 className="text-[18px] font-medium tracking-tight text-mdx-ink">
            {section.title}
          </h3>
          {section.items.length > 0 ? (
            <ul className="mt-3 space-y-2">
              {section.items.map((item) => (
                <li key={item.text}>
                  <p
                      className="text-[14px] leading-[1.5] text-mdx-muted"
                  >
                    {item.text}
                  </p>
                  {item.children && item.children.length > 0 ? (
                    <ul className="mt-2 space-y-1.5 pl-3">
                      {item.children.map((child) => (
                        <li
                          key={child}
                          className="text-[13px] leading-[1.45] text-mdx-muted"
                        >
                          {child}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ))}
    </div>
  );
}

function ReleaseButton({
  button,
}: {
  button: NonNullable<ChangelogEntry["button"]>;
}) {
  const isExternal = /^https?:\/\//i.test(button.url);
  const className =
    "mt-10 inline-flex h-8 items-center rounded-full border border-mdx-hairline px-3.5 text-[13px] text-mdx-ink transition-colors hover:border-mdx-accent hover:bg-mdx-accent hover:text-white";

  if (isExternal) {
    return (
      <a
        href={button.url}
        target="_blank"
        rel="noreferrer"
        className={className}
      >
        {button.text}
      </a>
    );
  }

  return (
    <Link href={button.url} className={className}>
      {button.text}
    </Link>
  );
}

function ReleaseBand({
  entry,
  band,
  priority,
}: {
  entry: ChangelogEntry;
  band: Band;
  priority?: boolean;
}) {
  const paragraphs = lead(entry);
  const sections = entry.sections?.filter((section) => section.items.length > 0);
  const fallbackItems =
    !sections?.length && entry.items && entry.items.length > 0
      ? entry.items
      : null;

  return (
    <section
      id={entry.version.toLowerCase().replace(/\s+/g, "-")}
      className={cn(
        "px-5 py-16 md:px-6 md:py-24",
        band === "linen" && "bg-mdx-canvas",
        band === "grey" && "bg-mdx-surface"
      )}
    >
      <div className="mx-auto w-full max-w-[1120px]">
        <p className="text-[13px] text-mdx-muted">{kicker(entry)}</p>
        <h2
          className="mdx-display mt-3 max-w-3xl text-mdx-ink"
          style={{ fontSize: "clamp(1.75rem, 3.4vw, 3rem)" }}
        >
          {entry.title}
        </h2>
        {paragraphs.length > 0 ? (
          <div className="mt-5 max-w-[40rem] space-y-4">
            {paragraphs.map((paragraph) => (
              <p
                key={paragraph}
                className="text-[15px] leading-relaxed text-mdx-muted"
              >
                {paragraph}
              </p>
            ))}
          </div>
        ) : null}

        {entry.image ? (
          <ReleaseImage
            src={entry.image}
            alt={`${entry.title} in Melodex Studio`}
            priority={priority}
          />
        ) : null}

        {sections && sections.length > 0 ? (
          <FeatureGrid sections={sections} />
        ) : fallbackItems ? (
          <ul className="mt-10 grid gap-3 sm:grid-cols-2">
            {fallbackItems.map((item) => (
              <li key={item} className="text-[14px] leading-[1.5] text-mdx-muted">
                {item}
              </li>
            ))}
          </ul>
        ) : null}

        {entry.closing ? (
          <div className="mt-16 max-w-[40rem]">
            <h3 className="text-[18px] font-medium text-mdx-ink">
              {entry.closing.title}
            </h3>
            <div className="mt-4 space-y-4">
              {entry.closing.paragraphs.map((paragraph) => (
                <p
                  key={paragraph}
                  className="text-[15px] leading-relaxed text-mdx-muted"
                >
                  {paragraph}
                </p>
              ))}
            </div>
          </div>
        ) : null}

        {entry.button ? (
          <ReleaseButton button={entry.button} />
        ) : null}
      </div>
    </section>
  );
}

export const Changelog1 = ({
  title = "What's new",
  description = "Release notes for Melodex Studio.",
  entries = defaultEntries,
  className,
}: Changelog1Props) => {
  return (
    <div className={cn("bg-mdx-canvas", className)}>
      <PageHero
        kicker="Updates"
        title={title}
        description={description}
        actions={
          <>
            <StorePill href="/download">Download</StorePill>
            <StoreGhost href="/product">See the studio</StoreGhost>
          </>
        }
      />

      {entries.length > 0 ? (
        entries.map((entry, index) => (
          <ReleaseBand
            key={`${entry.version}-${entry.date}-${index}`}
            entry={entry}
            band={BANDS[index % BANDS.length]}
            priority={index === 0}
          />
        ))
      ) : (
        <section className="bg-mdx-surface px-5 py-24 md:px-6">
          <p className="mx-auto max-w-[1120px] text-[15px] text-mdx-muted">
            No releases yet.
          </p>
        </section>
      )}
    </div>
  );
};
