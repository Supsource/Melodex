import Image from "next/image";
import Link from "next/link";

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

const BANDS = ["dark", "linen", "grey"] as const;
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
  onDark,
}: {
  src: string;
  alt: string;
  priority?: boolean;
  onDark?: boolean;
}) {
  return (
    <div
      className={cn(
        "relative mt-10 overflow-hidden rounded-[24px] bg-black",
        onDark && "ring-1 ring-white/12"
      )}
    >
      <Image
        src={src}
        alt={alt}
        width={2940}
        height={1912}
        className="h-auto w-full object-contain"
        sizes="(min-width: 1440px) 1440px, 100vw"
        priority={priority}
      />
    </div>
  );
}

function FeatureGrid({
  sections,
  onDark,
}: {
  sections: ChangelogSection[];
  onDark: boolean;
}) {
  return (
    <div className="mt-14 grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
      {sections.map((section) => (
        <div key={section.title}>
          <h3
            className={cn(
              "text-[18px] font-medium tracking-tight",
              onDark ? "text-white" : "text-[#1c2b33]"
            )}
          >
            {section.title}
          </h3>
          {section.items.length > 0 ? (
            <ul className="mt-3 space-y-2">
              {section.items.map((item) => (
                <li key={item.text}>
                  <p
                    className={cn(
                      "text-[14px] leading-[1.5]",
                      onDark ? "text-white/65" : "text-[#5d6c7b]"
                    )}
                  >
                    {item.text}
                  </p>
                  {item.children && item.children.length > 0 ? (
                    <ul className="mt-2 space-y-1.5 pl-3">
                      {item.children.map((child) => (
                        <li
                          key={child}
                          className={cn(
                            "text-[13px] leading-[1.45]",
                            onDark ? "text-white/50" : "text-[#5d6c7b]"
                          )}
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
  onDark,
}: {
  button: NonNullable<ChangelogEntry["button"]>;
  onDark: boolean;
}) {
  const isExternal = /^https?:\/\//i.test(button.url);
  const className = cn(
    "mt-10 inline-flex h-11 items-center rounded-full border-2 px-[22px] text-[14px] tracking-[-0.14px]",
    onDark
      ? "border-white/20 text-white hover:bg-white/10"
      : "border-[rgba(10,19,23,0.12)] text-[#1c2b33] hover:bg-[#1c2b33] hover:text-white"
  );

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
  const onDark = band === "dark";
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
        "px-6 py-16 md:px-10 md:py-24",
        band === "dark" && "bg-black",
        band === "linen" && "bg-[#f2f0e6]",
        band === "grey" && "bg-[#f1f4f7]"
      )}
    >
      <div className="mx-auto w-full max-w-[1440px]">
        <p
          className={cn(
            "text-[14px] font-medium tracking-[-0.14px]",
            onDark ? "text-[#b28735]" : "text-[#5d6c7b]"
          )}
        >
          {kicker(entry)}
        </p>
        <h2
          className={cn(
            "mt-3 max-w-3xl font-medium tracking-tight",
            onDark ? "text-white" : "text-[#1c2b33]"
          )}
          style={{ fontSize: "clamp(1.75rem, 3.4vw, 3rem)", lineHeight: 1.2 }}
        >
          {entry.title}
        </h2>
        {paragraphs.length > 0 ? (
          <div className="mt-5 max-w-[40rem] space-y-4">
            {paragraphs.map((paragraph) => (
              <p
                key={paragraph}
                className={cn(
                  "text-[18px] leading-[1.44]",
                  onDark ? "text-white/70" : "text-[#5d6c7b]"
                )}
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
            onDark={onDark}
          />
        ) : null}

        {sections && sections.length > 0 ? (
          <FeatureGrid sections={sections} onDark={onDark} />
        ) : fallbackItems ? (
          <ul className="mt-10 grid gap-3 sm:grid-cols-2">
            {fallbackItems.map((item) => (
              <li
                key={item}
                className={cn(
                  "text-[14px] leading-[1.5]",
                  onDark ? "text-white/65" : "text-[#5d6c7b]"
                )}
              >
                {item}
              </li>
            ))}
          </ul>
        ) : null}

        {entry.closing ? (
          <div className="mt-16 max-w-[40rem]">
            <h3
              className={cn(
                "text-[18px] font-medium",
                onDark ? "text-white" : "text-[#1c2b33]"
              )}
            >
              {entry.closing.title}
            </h3>
            <div className="mt-4 space-y-4">
              {entry.closing.paragraphs.map((paragraph) => (
                <p
                  key={paragraph}
                  className={cn(
                    "text-[18px] leading-[1.44]",
                    onDark ? "text-white/70" : "text-[#5d6c7b]"
                  )}
                >
                  {paragraph}
                </p>
              ))}
            </div>
          </div>
        ) : null}

        {entry.button ? (
          <ReleaseButton button={entry.button} onDark={onDark} />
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
    <div className={className}>
      <section className="bg-black px-6 pb-8 pt-32 text-center md:px-10 md:pb-10 md:pt-40">
        <div className="mx-auto max-w-[720px]">
          <p className="text-[14px] font-medium tracking-[-0.14px] text-white/55">
            Updates
          </p>
          <h1
            className="mt-3 font-medium tracking-tight text-white"
            style={{
              fontSize: "clamp(2.5rem, 7vw, 4rem)",
              lineHeight: 1.16,
            }}
          >
            {title}
          </h1>
          <p className="mx-auto mt-5 max-w-lg text-[18px] leading-[1.44] text-white/70">
            {description}
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <StorePill href="/download" onDark>
              Download
            </StorePill>
            <StoreGhost href="/product" onDark>
              See the studio
            </StoreGhost>
          </div>
        </div>
      </section>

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
        <section className="bg-[#f1f4f7] px-6 py-24 md:px-10">
          <p className="mx-auto max-w-[1440px] text-[18px] text-[#5d6c7b]">
            No releases yet.
          </p>
        </section>
      )}
    </div>
  );
};
