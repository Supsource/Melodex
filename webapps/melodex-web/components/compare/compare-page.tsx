import Link from "next/link";
import { ArrowRight, Check, SlidersHorizontal, Sparkles } from "lucide-react";

import { BenchmarkScatter } from "@/components/compare/benchmark-scatter";
import { StoreGhost, StorePill } from "@/components/landing";
import type { ComparePage as ComparePageData } from "@/lib/compare/data";

function WorkflowDiagram({ page }: { page: ComparePageData }) {
  return (
    <section className="px-5 py-12 md:px-6 md:py-18">
      <div className="mx-auto max-w-[1120px]">
        <div className="grid gap-8 md:grid-cols-[0.72fr_1.28fr] md:items-end">
          <div>
            <p className="mdx-kicker">Workflow</p>
            <h2 className="mt-3 text-[clamp(2rem,4vw,3.15rem)] leading-[1.05] text-mdx-ink">
              {page.workflowTitle}
            </h2>
            <p className="mt-5 max-w-sm text-[15px] leading-relaxed text-mdx-muted">
              The point is not that Melodex has more controls. It moves the
              first musical decision closer to the front of the process.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {[
              ["01", "Brief", "Say the direction before setup starts."],
              ["02", "Draft", "Hear coordinated parts together."],
              ["03", "Refine", "Change the musical outcome directly."],
            ].map(([number, title, body]) => (
              <div
                key={title}
                className="border-t border-mdx-hairline pt-4"
              >
                <p className="font-mono text-[11px] font-semibold text-mdx-muted">
                  {number}
                </p>
                <h3 className="mt-2 font-sans text-[15px] font-semibold text-mdx-ink">
                  {title}
                </h3>
                <p className="mt-2 text-[13px] leading-relaxed text-mdx-muted">
                  {body}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-9 overflow-hidden border border-mdx-hairline bg-white">
          <div className="grid border-b border-mdx-hairline md:grid-cols-[1fr_1fr]">
            <div className="flex items-center gap-3 bg-mdx-surface px-5 py-4">
              <SlidersHorizontal className="size-4 text-mdx-muted" />
              <div>
                <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-mdx-muted">
                  {page.shortName} path
                </p>
                <p className="mt-1 text-[13px] text-mdx-muted">
                  Assemble the song by hand from separate decisions.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 border-t border-mdx-hairline bg-[color-mix(in_srgb,var(--mdx-accent)_7%,white)] px-5 py-4 md:border-l md:border-t-0">
              <Sparkles className="size-4 text-mdx-accent" />
              <div>
                <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-mdx-accent">
                  Melodex path
                </p>
                <p className="mt-1 text-[13px] text-mdx-ink">
                  Start with a song-shaped draft and edit from there.
                </p>
              </div>
            </div>
          </div>

          <div className="relative grid md:grid-cols-[1fr_72px_1fr]">
            <div className="absolute bottom-0 left-1/2 top-0 hidden w-px -translate-x-1/2 bg-mdx-hairline md:block" />

            <div className="divide-y divide-mdx-hairline">
              {page.workflowSteps.map((step, index) => (
                <div
                  key={step.label}
                  className="grid min-h-[118px] grid-cols-[56px_1fr] gap-4 px-5 py-5"
                >
                  <span className="mt-1 flex size-9 items-center justify-center rounded-full border border-mdx-hairline bg-white font-mono text-[12px] font-semibold text-mdx-muted">
                    {index + 1}
                  </span>
                  <div>
                    <h3 className="font-sans text-[15px] font-semibold text-mdx-ink">
                      {step.label}
                    </h3>
                    <p className="mt-2 text-[14px] leading-relaxed text-mdx-muted">
                      {step.traditional}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden flex-col items-center justify-around bg-white md:flex">
              {page.workflowSteps.map((step) => (
                <div
                  key={step.label}
                  className="flex size-10 items-center justify-center rounded-full border border-mdx-hairline bg-white shadow-[0_8px_24px_rgba(15,23,42,0.06)]"
                >
                  <ArrowRight className="size-4 text-mdx-muted" />
                </div>
              ))}
            </div>

            <div className="divide-y divide-mdx-hairline border-t border-mdx-hairline md:border-t-0">
              {page.workflowSteps.map((step, index) => (
                <div
                  key={step.label}
                  className="grid min-h-[118px] grid-cols-[56px_1fr] gap-4 bg-[color-mix(in_srgb,var(--mdx-accent)_5%,white)] px-5 py-5"
                >
                  <span className="mt-1 flex size-9 items-center justify-center rounded-full bg-mdx-accent text-white">
                    <Check className="size-4" />
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-sans text-[15px] font-semibold text-mdx-ink">
                        {step.label}
                      </h3>
                      <span className="font-mono text-[11px] font-semibold text-mdx-accent">
                        0{index + 1}
                      </span>
                    </div>
                    <p className="mt-2 text-[14px] leading-relaxed text-mdx-ink">
                      {step.melodex}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function ReasonGrid({ page }: { page: ComparePageData }) {
  return (
    <section className="px-5 py-12 md:px-6 md:py-16">
      <div className="mx-auto grid max-w-[1120px] gap-6 md:grid-cols-[0.8fr_1.2fr]">
        <div>
          <p className="mdx-kicker">Why creators switch</p>
          <h2 className="mt-3 text-[clamp(2rem,4vw,3rem)] leading-[1.05] text-mdx-ink">
            The difference is not more buttons. It is a different starting point.
          </h2>
        </div>
        <div className="grid gap-3">
          {page.reasons.map((reason) => (
            <article
              key={reason.title}
              className="border border-mdx-hairline bg-white p-5"
            >
              <h3 className="font-sans text-[16px] font-semibold text-mdx-ink">
                {reason.title}
              </h3>
              <p className="mt-3 text-[14px] leading-relaxed text-mdx-muted">
                {reason.body}
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function CompareArticle({ page }: { page: ComparePageData }) {
  return (
    <section className="px-5 py-12 md:px-6 md:py-18">
      <article className="mx-auto grid max-w-[1120px] gap-10 border-t border-mdx-hairline pt-12 md:grid-cols-[0.72fr_1.28fr]">
        <div>
          <p className="mdx-kicker">Deep comparison</p>
          <h2 className="mt-3 text-[clamp(2rem,4vw,3.15rem)] leading-[1.05] text-mdx-ink">
            {page.articleTitle}
          </h2>
          <p className="mt-5 text-[15px] leading-relaxed text-mdx-muted">
            {page.articleLead}
          </p>
        </div>

        <div className="space-y-9">
          {page.articleSections.map((section) => (
            <section key={section.title}>
              <h3 className="font-sans text-[20px] font-semibold leading-tight text-mdx-ink">
                {section.title}
              </h3>
              <div className="mt-4 space-y-4">
                {section.body.map((paragraph) => (
                  <p
                    key={paragraph}
                    className="text-[16px] leading-[1.75] text-mdx-muted"
                  >
                    {paragraph}
                  </p>
                ))}
              </div>
            </section>
          ))}
        </div>
      </article>
    </section>
  );
}

export function ComparePage({ page }: { page: ComparePageData }) {
  return (
    <main className="flex-1 bg-mdx-canvas">
      <section className="px-5 pb-12 pt-28 md:px-6 md:pb-16 md:pt-36">
        <div className="mx-auto max-w-[1120px]">
          <div>
            <p className="mdx-kicker">Melodex compared</p>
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
              <StorePill href="/download">Download Melodex</StorePill>
              <StoreGhost href="/product">See product</StoreGhost>
            </div>
          </div>
        </div>
      </section>

      <BenchmarkScatter page={page} />
      <WorkflowDiagram page={page} />
      <ReasonGrid page={page} />
      <CompareArticle page={page} />

      <section className="px-5 py-14 md:px-6 md:py-20">
        <div className="mx-auto flex max-w-[1120px] flex-col gap-6 border-t border-mdx-hairline pt-10 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="mdx-kicker">Next</p>
            <h2 className="mt-3 text-[clamp(2rem,4vw,3rem)] leading-[1.05] text-mdx-ink">
              Start from the song, then choose where to finish it.
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/download"
              className="rounded-full bg-mdx-ink px-5 py-3 text-[14px] font-semibold text-white transition-opacity hover:opacity-90"
            >
              Download
            </Link>
            <Link
              href="/pricing"
              className="rounded-full border border-mdx-hairline px-5 py-3 text-[14px] font-semibold text-mdx-ink transition-colors hover:bg-mdx-surface"
            >
              Pricing
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
