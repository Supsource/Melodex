import { ArrowRight, Check } from "lucide-react";
import Link from "next/link";

import { StoreGhost, StorePill } from "@/components/landing";
import type { ComparePage as ComparePageData } from "@/lib/compare/data";

function ComparisonTable({ page }: { page: ComparePageData }) {
  return (
    <section className="px-5 py-12 md:px-6 md:py-18">
      <div className="mx-auto max-w-[1120px]">
        <div className="max-w-2xl">
          <p className="mdx-kicker">At a glance</p>
          <h2 className="mt-3 text-[clamp(2rem,4vw,3.15rem)] leading-[1.05] text-mdx-ink">
            {page.comparisonTitle}
          </h2>
          <p className="mt-5 text-[15px] leading-relaxed text-mdx-muted">
            {page.comparisonIntro}
          </p>
        </div>

        <div className="mt-10 overflow-hidden border border-mdx-hairline bg-white">
          <div className="hidden grid-cols-[0.65fr_1fr_1fr] border-b border-mdx-hairline bg-mdx-surface text-[12px] font-semibold uppercase tracking-[0.12em] text-mdx-muted md:grid">
            <div className="px-5 py-4">Workflow area</div>
            <div className="border-l border-mdx-hairline px-5 py-4">{page.name}</div>
            <div className="border-l border-mdx-hairline px-5 py-4">Melodex</div>
          </div>
          <div className="divide-y divide-mdx-hairline">
            {page.rows.map((row) => (
              <div key={row.topic} className="grid md:grid-cols-[0.65fr_1fr_1fr]">
                <div className="bg-mdx-surface px-5 py-4 text-[13px] font-semibold text-mdx-ink">
                  {row.topic}
                </div>
                <div className="border-t border-mdx-hairline px-5 py-4 text-[14px] leading-relaxed text-mdx-muted md:border-l md:border-t-0">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.12em] text-mdx-muted md:hidden">{page.name}</span>
                  {row.competitor}
                </div>
                <div className="border-t border-mdx-hairline bg-[color-mix(in_srgb,var(--mdx-accent)_5%,white)] px-5 py-4 text-[14px] leading-relaxed text-mdx-ink md:border-l md:border-t-0">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.12em] text-mdx-accent md:hidden">Melodex</span>
                  {row.melodex}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function DetailSections({ page }: { page: ComparePageData }) {
  return (
    <section className="px-5 py-12 md:px-6 md:py-18">
      <div className="mx-auto grid max-w-[1120px] gap-3 md:grid-cols-3">
        {page.sections.map((section) => (
          <article key={section.title} className="border border-mdx-hairline bg-white p-6">
            <h2 className="text-[18px] font-semibold text-mdx-ink">{section.title}</h2>
            <div className="mt-4 space-y-4">
              {section.body.map((paragraph) => (
                <p key={paragraph} className="text-[14px] leading-[1.75] text-mdx-muted">
                  {paragraph}
                </p>
              ))}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function Workflow({ page }: { page: ComparePageData }) {
  return (
    <section className="border-y border-mdx-hairline bg-mdx-surface px-5 py-16 md:px-6 md:py-24">
      <div className="mx-auto max-w-[1120px]">
        <p className="mdx-kicker">Working together</p>
        <h2 className="mt-3 max-w-3xl text-[clamp(2rem,4vw,3.15rem)] leading-[1.05] text-mdx-ink">
          {page.workflowTitle}
        </h2>
        <div className="mt-10 grid gap-3 md:grid-cols-3">
          {page.workflowSteps.map((step, index) => (
            <article key={step.label} className="bg-white p-6 ring-1 ring-mdx-hairline">
              <div className="flex items-center justify-between gap-4">
                <span className="font-mono text-[11px] font-semibold text-mdx-muted">0{index + 1}</span>
                <ArrowRight className="size-4 text-mdx-accent" aria-hidden />
              </div>
              <h3 className="mt-4 text-[17px] font-semibold text-mdx-ink">{step.label}</h3>
              <p className="mt-4 text-[12px] font-semibold uppercase tracking-[0.1em] text-mdx-muted">{page.shortName}</p>
              <p className="mt-2 text-[14px] leading-relaxed text-mdx-muted">{step.competitor}</p>
              <p className="mt-5 text-[12px] font-semibold uppercase tracking-[0.1em] text-mdx-accent">Melodex</p>
              <p className="mt-2 text-[14px] leading-relaxed text-mdx-ink">{step.melodex}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export function ComparePage({ page }: { page: ComparePageData }) {
  return (
    <main className="flex-1 bg-mdx-canvas">
      <section className="px-5 pb-12 pt-28 md:px-6 md:pb-16 md:pt-36">
        <div className="mx-auto max-w-[1120px]">
          <nav aria-label="Breadcrumb">
            <ol className="flex flex-wrap items-center gap-2 text-[13px] text-mdx-muted">
              <li><Link href="/" className="hover:text-mdx-ink">Home</Link></li>
              <li aria-hidden>/</li>
              <li><Link href="/compare" className="hover:text-mdx-ink">Compare</Link></li>
              <li aria-hidden>/</li>
              <li aria-current="page" className="text-mdx-ink">{page.name}</li>
            </ol>
          </nav>
          <p className="mdx-kicker mt-10">{page.title}</p>
          <h1
            className="mdx-display mt-3 max-w-4xl text-mdx-ink"
            style={{ fontSize: "clamp(2.6rem, 6vw, 5.1rem)" }}
          >
            {page.heroClaim}
          </h1>
          <p className="mt-6 max-w-2xl text-[17px] leading-relaxed text-mdx-muted">
            {page.heroBody}
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <StorePill href="/product">See how Melodex works</StorePill>
            <StoreGhost href="/product/export">See export options</StoreGhost>
          </div>
        </div>
      </section>

      <ComparisonTable page={page} />
      <DetailSections page={page} />
      <Workflow page={page} />

      <section className="px-5 py-14 md:px-6 md:py-20">
        <div className="mx-auto grid max-w-[1120px] gap-8 border-t border-mdx-hairline pt-10 md:grid-cols-[1fr_auto] md:items-center">
          <div>
            <p className="mdx-kicker">Takeaway</p>
            <h2 className="mt-3 text-[clamp(2rem,4vw,3rem)] leading-[1.05] text-mdx-ink">
              {page.takeaway}
            </h2>
            <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-mdx-muted">
              {page.takeawayBody}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/blog/traditional-daws-vs-melodex-studio" className="inline-flex items-center gap-2 text-[14px] font-semibold text-mdx-link hover:underline">
              Read the DAW essay <ArrowRight className="size-4" aria-hidden />
            </Link>
            <Link href="/download" className="inline-flex items-center gap-2 rounded-full bg-mdx-ink px-5 py-3 text-[14px] font-semibold text-white transition-opacity hover:opacity-90">
              <Check className="size-4" aria-hidden /> Try Melodex
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
