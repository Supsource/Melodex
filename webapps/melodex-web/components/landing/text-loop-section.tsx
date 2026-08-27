import TextLoop from "@/components/ui/text-loop";

export function TextLoopSection() {
  return (
    <section className="bg-mdx-bg px-[var(--mdx-content-padding)] py-6 md:py-8">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-center">
        <TextLoop
          staticText="Compose"
          rotatingTexts={["Limitless", "Timeless", "Flawless"]}
          className="font-serif"
          staticTextClassName="text-mdx-fg"
          rotatingTextClassName="from-mdx-accent to-mdx-accent-muted dark:from-mdx-accent dark:to-mdx-accent-muted"
          backgroundClassName="via-mdx-accent/20 to-mdx-accent/40 dark:via-mdx-accent/15 dark:to-mdx-accent/35"
          cursorClassName="bg-mdx-accent"
        />
      </div>
    </section>
  );
}
