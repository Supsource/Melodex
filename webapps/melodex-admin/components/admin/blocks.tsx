import Link from "@/components/admin/admin-link";
import { ChevronDown, Info } from "lucide-react";
import { Panel } from "./panel";
import { TrendChart } from "./analytics-charts";

import { formatNumber } from "@/lib/admin/format";
import type { WindowMetric } from "@/lib/admin/metrics";
import { cn } from "@/lib/utils";

export function PageTitle({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  return (
    <header className="mb-7">
      <h1 className="text-3xl font-normal tracking-tight text-mdx-fg">
        {title}
      </h1>
      {description ? (
        <p className="mt-1 max-w-3xl text-sm text-mdx-fg-muted">
          {description}
        </p>
      ) : null}
    </header>
  );
}

export function Warnings({
  warnings,
  error,
}: {
  warnings: string[];
  error: string | null;
}) {
  if (!error && warnings.length === 0) return null;
  return (
    <details
      open={!!error}
      className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
    >
      <summary className="flex items-center gap-2 font-medium">
        <Info className="size-4" />
        {error
          ? "Analytics could not be loaded"
          : `${warnings.length} data source ${warnings.length === 1 ? "needs" : "need"} attention`}
        <ChevronDown className="panel-chevron ml-auto size-4" />
      </summary>
      <div className="mt-3 space-y-2 break-words">
        {error ? <p>{error}</p> : null}
        {warnings.map((warning) => (
          <p key={warning}>{warning}</p>
        ))}
        <p className="mt-1 text-amber-800">
          Some metrics may be incomplete while a source is unavailable.
        </p>
      </div>
    </details>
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
    <div className="rounded-2xl border border-mdx-border bg-white p-5 ">
      <p className="text-sm text-mdx-fg-muted">{label}</p>
      <div className="mt-1 flex items-baseline gap-2">
        <p className="text-3xl font-normal tracking-tight tabular-nums text-mdx-fg">
          {value}
        </p>
        {delta ? (
          <p className="rounded-md bg-neutral-100 px-2 py-1 text-xs font-medium tabular-nums text-neutral-800">
            {delta}
          </p>
        ) : null}
      </div>
      {hint ? (
        <details className="metric-footnote mt-4 rounded-md px-3 py-2.5 text-xs text-mdx-fg-muted">
          <summary className="flex w-fit items-center gap-1.5">
            <Info className="size-3" />
            About this metric
            <ChevronDown className="panel-chevron size-3" />
          </summary>
          <p className="mt-2 leading-relaxed">{hint}</p>
        </details>
      ) : null}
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
    <div className="rounded-2xl border border-mdx-border bg-white p-5 ">
      <p className="text-sm text-mdx-fg-muted">{label}</p>
      {unavailable ? (
        <p className="mt-2 text-sm text-mdx-fg-muted">Unavailable</p>
      ) : (
        <div className="mt-2 space-y-1">
          {rows.map(([name, metric]) => (
            <div
              key={name}
              className="grid grid-cols-[2.5rem_1fr_auto] gap-3 text-sm tabular-nums"
            >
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

export function Section({
  title,
  children,
  action,
  defaultOpen = true,
}: {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  defaultOpen?: boolean;
}) {
  return (
    <Panel title={title} action={action} defaultOpen={defaultOpen}>
      {children}
    </Panel>
  );
}

export function DataTable({
  columns,
  children,
}: {
  columns: string[];
  children: React.ReactNode;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-mdx-border bg-white">
      <table className="admin-table w-full min-w-[560px] border-collapse text-left text-sm">
        <thead className="bg-neutral-50 text-[11px] uppercase tracking-[0.12em] text-mdx-fg-subtle">
          <tr>
            {columns.map((column) => (
              <th key={column} className="px-4 py-3 font-semibold">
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
  return (
    <p className="rounded-md border border-dashed border-mdx-border px-3 py-6 text-sm text-mdx-fg-muted">
      {children}
    </p>
  );
}

export function Bars({ rows }: { rows: { label: string; value: number }[] }) {
  return (
    <TrendChart
      data={rows.map((row) => ({ date: row.label, value: row.value }))}
      series={[{ key: "value", label: "Activity" }]}
    />
  );
}

export function UserLink({ id, email }: { id: string; email: string | null }) {
  return (
    <Link
      href={`/users/${id}`}
      className={cn("text-mdx-fg underline-offset-2 hover:underline")}
    >
      {email || id}
    </Link>
  );
}
