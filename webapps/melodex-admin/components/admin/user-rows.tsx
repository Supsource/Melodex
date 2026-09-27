"use client";

import Link from "@/components/admin/admin-link";
import { Fragment, useState } from "react";
import { ChevronDown, ArrowUpRight, Users } from "lucide-react";
import type { UserStat } from "@/lib/admin/metrics";
import {
  formatNumber,
  formatUsdFromCents,
  formatWhen,
} from "@/lib/admin/format";

export function UserRows({ rows }: { rows: UserStat[] }) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(0);
  const size = 20;
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(page, pages - 1);
  const visible = rows.slice(current * size, (current + 1) * size);
  return (
    <div className="overflow-hidden rounded-2xl border border-mdx-border bg-white">
      <div className="flex items-center gap-2 border-b border-mdx-border px-5 py-4 text-sm font-semibold">
        <Users className="size-4 text-neutral-800" />
        User directory
        <span className="ml-1 rounded-full bg-neutral-100 px-2 py-0.5 text-xs text-mdx-fg-muted">
          {formatNumber(rows.length)}
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="admin-table w-full min-w-[650px] text-left text-sm">
          <thead className="bg-neutral-50 text-xs text-mdx-fg-muted">
            <tr>
              {[
                "User",
                "Plan",
                "Songs",
                "AI actions",
                "Last active",
                "Details",
              ].map((label) => (
                <th key={label} className="px-4 py-3 font-medium">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-mdx-border">
            {visible.map((user) => (
              <Fragment key={user.id}>
                <tr>
                  <td>
                    <div className="flex items-center gap-3">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-xs font-semibold text-neutral-800">
                        {(user.email || user.id).slice(0, 2).toUpperCase()}
                      </span>
                      <div>
                        <Link
                          href={`/users/${user.id}`}
                          className="font-medium hover:text-neutral-800"
                        >
                          {user.email || user.id}
                        </Link>
                        <p className="mt-0.5 text-[11px] text-mdx-fg-muted">
                          Joined {formatWhen(user.createdAt)}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td>
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-medium capitalize ${user.paying ? "bg-neutral-100 text-neutral-800" : "bg-neutral-100 text-neutral-600"}`}
                    >
                      {user.plan}
                    </span>
                  </td>
                  <td className="tabular-nums">{formatNumber(user.songs)}</td>
                  <td className="tabular-nums">
                    {formatNumber(user.aiActions)}
                  </td>
                  <td className="text-xs text-mdx-fg-muted">
                    {user.activeNow ? (
                      <span className="rounded-full bg-teal-50 px-2 py-1 font-medium text-teal-700">
                        Active now
                      </span>
                    ) : (
                      formatWhen(user.lastActive)
                    )}
                  </td>
                  <td>
                    <button
                      type="button"
                      aria-label={`${expanded.has(user.id) ? "Collapse" : "Expand"} details for ${user.email || user.id}`}
                      aria-expanded={expanded.has(user.id)}
                      aria-controls={`user-${user.id}`}
                      onClick={() =>
                        setExpanded((previous) => {
                          const next = new Set(previous);
                          if (next.has(user.id)) next.delete(user.id);
                          else next.add(user.id);
                          return next;
                        })
                      }
                      className="rounded-lg border border-mdx-border p-2 hover:bg-neutral-100"
                    >
                      <ChevronDown
                        className={`size-4 transition-transform ${expanded.has(user.id) ? "rotate-180" : ""}`}
                      />
                    </button>
                  </td>
                </tr>
                <tr id={`user-${user.id}`} hidden={!expanded.has(user.id)}>
                  <td colSpan={6} className="bg-neutral-50/80">
                    <div className="grid gap-4 p-2 sm:grid-cols-3 lg:grid-cols-6">
                      {[
                        ["Projects", formatNumber(user.projects)],
                        ["Sessions", formatNumber(user.sessions)],
                        ["Exports", formatNumber(user.exports)],
                        [
                          "Amount paid",
                          formatUsdFromCents(user.amountPaidCents),
                        ],
                        ["Returning user", user.returning ? "Yes" : "No"],
                        ["Last AI action", formatWhen(user.lastAi)],
                      ].map(([label, value]) => (
                        <div key={label}>
                          <p className="text-[11px] text-mdx-fg-muted">
                            {label}
                          </p>
                          <p className="mt-1 text-xs font-medium">{value}</p>
                        </div>
                      ))}
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-mdx-border pt-3">
                      <span className="break-all font-mono text-[11px] text-mdx-fg-muted">
                        {user.id}
                      </span>
                      <Link
                        href={`/users/${user.id}`}
                        className="flex items-center gap-1 text-xs font-medium text-neutral-800"
                      >
                        Open full profile
                        <ArrowUpRight className="size-3" />
                      </Link>
                    </div>
                  </td>
                </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-mdx-border px-5 py-4 text-xs text-mdx-fg-muted">
        <span>
          Showing {current * size + 1}–
          {Math.min((current + 1) * size, rows.length)} of{" "}
          {formatNumber(rows.length)} users
        </span>
        <div className="flex items-center gap-3">
          <button
            disabled={current === 0}
            onClick={() => setPage(current - 1)}
            className="rounded-lg border border-mdx-border px-3 py-2 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Previous
          </button>
          <span>
            Page {current + 1} of {pages}
          </span>
          <button
            disabled={current + 1 >= pages}
            onClick={() => setPage(current + 1)}
            className="rounded-lg border border-mdx-border px-3 py-2 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
