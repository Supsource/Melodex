export function HomeIntro() {
  return (
    <section className="bg-mdx-bg px-[var(--mdx-content-padding)] pt-20 pb-10 md:pt-24 md:pb-12">
      <div className="mx-auto max-w-3xl text-center">
        <p className="text-sm font-medium uppercase tracking-[0.2em] text-mdx-accent">
          Why Melodex
        </p>
        <h2
          className="mt-6 font-serif font-normal tracking-tight text-mdx-fg"
          style={{ fontSize: "clamp(2.25rem, 5vw, 3.75rem)", lineHeight: 1.1 }}
        >
          Compose without friction.
        </h2>
        <p className="mx-auto mt-6 max-w-xl text-lg leading-relaxed text-mdx-fg-muted">
          Sync your sessions across devices, get help when you need it, and
          monitor your production pipeline — all from one studio.
        </p>
      </div>
    </section>
  );
}
