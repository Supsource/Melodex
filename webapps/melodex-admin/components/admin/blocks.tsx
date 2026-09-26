import Link from "next/link";

import { formatNumber } from "@/lib/admin/format";
import type { WindowMetric } from "@/lib/admin/metrics";
import { cn } from "@/lib/utils";

export function PageTitle({ title, description }: { title: string; description?: string }) {
  return (
    <header className="mb-6">
      <h1 className="font-serif text-2xl tracking-tight text-mdx-fg">{title}</h1>
      {description ? <p className="mt-1 max-w-3xl text-sm text-mdx-fg-muted">{description}</p> : null}
    </header>
  );
}

export function Warnings({ warnings, error }: { warnings: string[]; error: string | null }) {
  if (!error && warnings.length === 0) return null;
  return (
    <div className="mb-4 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-100">
      {error ? <p>{error}</p> : null}
      {warnings.map((warning) => (
        <p key={warning}>{warning}</p>
      ))}
      <p className="mt-1 text-amber-100/80">Numbers that depend on a failed read are not shown as zero.</p>
    </div>
  );
}

export function Stat({
  label,
  value,
  hint,
  delta,
}: {
  label: string;
  value: string;
  hint?: string;
  delta?: string;
}) {
  return (
    <div className="rounded-md border border-mdx-border bg-mdx-bg-elevated px-3 py-2.5">
      <p className="text-[11px] uppercase tracking-[0.14em] text-mdx-fg-subtle">{label}</p>
      <div className="mt-1 flex items-baseline gap-2">
        <p className="text-xl tabular-nums text-mdx-fg">{value}</p>
        {delta ? <p className="text-xs tabular-nums text-mdx-fg-muted">{delta}</p> : null}
      </div>
      {hint ? <p className="mt-1 text-xs text-mdx-fg-subtle">{hint}</p> : null}
    </div>
  );
}

export function WindowStats({
  label,
  windows,
  unavailable,
}: {
  label: string;
  windows: { day: WindowMetric; week: WindowMetric; month: WindowMetric };
  unavailable?: boolean;
}) {
  const rows = [
    ["24h", windows.day],
    ["7d", windows.week],
    ["30d", windows.month],
  ] as const;
  return (
    <div className="rounded-md border border-mdx-border bg-mdx-bg-elevated px-3 py-2.5">
      <p className="text-[11px] uppercase tracking-[0.14em] text-mdx-fg-subtle">{label}</p>
      {unavailable ? (
        <p className="mt-2 text-sm text-mdx-fg-muted">Unavailable</p>
      ) : (
        <div className="mt-2 space-y-1">
          {rows.map(([name, metric]) => (
            <div key={name} className="grid grid-cols-[2.5rem_1fr_auto] gap-3 text-sm tabular-nums">
              <span className="text-mdx-fg-subtle">{name}</span>
              <span>{formatNumber(metric.current)}</span>
              <span className="text-mdx-fg-muted">{metric.delta}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function Section({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="mt-8">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-medium text-mdx-fg">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function DataTable({ columns, children }: { columns: string[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-md border border-mdx-border">
      <table className="w-full min-w-[720px] border-collapse text-left text-sm">
        <thead className="bg-mdx-bg-elevated text-[11px] uppercase tracking-[0.12em] text-mdx-fg-subtle">
          <tr>
            {columns.map((column) => (
              <th key={column} className="px-3 py-2 font-medium">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-mdx-border">{children}</tbody>
      </table>
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-md border border-dashed border-mdx-border px-3 py-6 text-sm text-mdx-fg-muted">{children}</p>;
}

export function Bars({ rows }: { rows: { label: string; value: number }[] }) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  if (rows.every((row) => row.value === 0)) {
    return <Empty>No activity in this range yet.</Empty>;
  }
  return (
    <div className="space-y-1">
      {rows.map((row) => (
        <div key={row.label} className="grid grid-cols-[6.5rem_1fr_2.5rem] items-center gap-2 text-xs">
          <span className="text-mdx-fg-subtle">{row.label.slice(5)}</span>
          <div className="h-2 rounded-sm bg-mdx-bg-subtle">
            <div className="h-2 rounded-sm bg-mdx-accent" style={{ width: `${(row.value / max) * 100}%` }} />
          </div>
          <span className="tabular-nums text-mdx-fg-muted">{row.value}</span>
        </div>
      ))}
    </div>
  );
}

export function UserLink({ id, email }: { id: string; email: string | null }) {
  return (
    <Link href={`/users/${id}`} className={cn("text-mdx-fg underline-offset-2 hover:underline")}>
      {email || id}
    </Link>
  );
}
