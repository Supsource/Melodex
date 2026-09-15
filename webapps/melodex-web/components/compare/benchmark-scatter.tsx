import type { ComparePage } from "@/lib/compare/data";

function Bar({
  label,
  score,
  color,
  muted = false,
}: {
  label: string;
  score: number;
  color: string;
  muted?: boolean;
}) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3">
        <span className="truncate text-[13px] font-medium text-mdx-ink">
          {label}
        </span>
        <span className="font-mono text-[12px] text-mdx-muted">{score}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-mdx-surface-alt">
        <div
          className="h-full rounded-full"
          style={{
            width: `${score}%`,
            backgroundColor: muted ? "rgba(18, 22, 28, 0.34)" : color,
          }}
        />
      </div>
    </div>
  );
}

export function BenchmarkScatter({ page }: { page: ComparePage }) {
  return (
    <section className="px-5 py-12 md:px-6 md:py-16">
      <div className="mx-auto max-w-[1120px]">
        <div className="mb-8 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="mdx-kicker">Benchmark</p>
            <h2 className="mt-3 text-[clamp(2rem,4vw,3rem)] leading-[1.05] text-mdx-ink">
              {page.benchmarkTitle}
            </h2>
          </div>
          <p className="max-w-md text-[13px] leading-relaxed text-mdx-muted">
            {page.benchmarkNote}
          </p>
        </div>

        <div className="overflow-hidden border border-mdx-hairline bg-white">
          <div className="grid grid-cols-[1fr_auto_auto] items-center gap-4 border-b border-mdx-hairline px-5 py-4">
            <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-mdx-muted">
              Task
            </div>
            <div
              className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em]"
              style={{ color: "#0a8fd4" }}
            >
              Melodex
            </div>
            <div
              className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em]"
              style={{ color: page.color }}
            >
              {page.shortName}
            </div>
          </div>

          <div className="bg-[linear-gradient(to_right,rgba(18,22,28,0.045)_1px,transparent_1px),linear-gradient(to_bottom,rgba(18,22,28,0.045)_1px,transparent_1px)] bg-[size:64px_64px]">
            {page.benchmarkRows.map((row) => (
              <article
                key={row.task}
                className="grid gap-5 border-b border-mdx-hairline px-5 py-6 last:border-b-0 md:grid-cols-[220px_1fr_280px] md:items-center"
              >
                <div>
                  <h3 className="font-sans text-[15px] font-semibold text-mdx-ink">
                    {row.task}
                  </h3>
                  <p className="mt-2 text-[12px] leading-relaxed text-mdx-muted">
                    {row.note}
                  </p>
                </div>

                <div className="grid gap-4">
                  <Bar
                    label={row.melodex}
                    score={row.melodexScore}
                    color="#0a8fd4"
                  />
                  <Bar
                    label={row.competitor}
                    score={row.competitorScore}
                    color={page.color}
                    muted={row.competitorScore > row.melodexScore}
                  />
                </div>

                <div className="hidden border-l border-mdx-hairline pl-5 text-[13px] leading-relaxed text-mdx-muted md:block">
                  {row.melodexScore >= row.competitorScore
                    ? "Melodex wins this part of the workflow because the musical decision happens before manual setup."
                    : `${page.shortName} wins here because detailed production work belongs inside a mature DAW.`}
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
