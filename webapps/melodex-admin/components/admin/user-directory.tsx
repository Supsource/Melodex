import Link from "next/link";

import { DataTable, Empty, PageTitle, UserLink, Warnings } from "@/components/admin/blocks";
import { formatNumber, formatUsdFromCents, formatWhen } from "@/lib/admin/format";
import { loadAnalytics } from "@/lib/admin/load";
import { buildReport, type UserStat } from "@/lib/admin/metrics";

type Filter = "all" | "active" | "paying";
type SortKey = "created" | "active" | "songs" | "ai" | "paid";

export async function UserDirectory({
  filter,
  searchParams,
}: {
  filter: Filter;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const q = (typeof params.q === "string" ? params.q : "").trim().toLowerCase();
  const sort: SortKey = params.sort === "active" || params.sort === "songs" || params.sort === "ai" || params.sort === "paid" ? params.sort : "created";
  const loaded = await loadAnalytics();
  const title = filter === "active" ? "Active in the last 2 minutes" : filter === "paying" ? "Paying users" : "All users";

  if (loaded.error) {
    return (
      <>
        <PageTitle title={title} />
        <Warnings warnings={loaded.warnings} error={loaded.error} />
      </>
    );
  }

  const report = buildReport(loaded.facts);
  let rows = report.users;
  if (filter === "active") rows = rows.filter((user) => user.activeNow);
  if (filter === "paying") rows = rows.filter((user) => user.paying);
  if (q) rows = rows.filter((user) => user.email?.toLowerCase().includes(q) || user.id.toLowerCase().includes(q));
  rows = [...rows].sort((a, b) => compare(a, b, sort));

  const base = filter === "active" ? "/users/active" : filter === "paying" ? "/users/paying" : "/users";

  return (
    <>
      <PageTitle title={title} description="Search matches email or user id. Paid amounts stay blank when Dodo did not include a charge. Session, export, and presence columns count only events recorded after instrumentation. They are not backfilled." />
      <Warnings warnings={loaded.warnings} error={null} />
      <form className="mb-3 flex flex-wrap items-center gap-2" action={base}>
        <input
          name="q"
          defaultValue={q}
          placeholder="Email or user id"
          className="w-64 rounded-md border border-mdx-border bg-mdx-bg-elevated px-3 py-1.5 text-sm outline-none focus:border-mdx-accent"
        />
        <input type="hidden" name="sort" value={sort} />
        <button className="rounded-md border border-mdx-border px-3 py-1.5 text-sm" type="submit">
          Search
        </button>
        <SortLink href={base} sort="created" current={sort} q={q} label="Signup" />
        <SortLink href={base} sort="active" current={sort} q={q} label="Last active" />
        <SortLink href={base} sort="songs" current={sort} q={q} label="Songs" />
        <SortLink href={base} sort="ai" current={sort} q={q} label="AI" />
        <SortLink href={base} sort="paid" current={sort} q={q} label="Paid" />
      </form>
      {rows.length === 0 ? (
        <Empty>{q ? "No users match that search." : "No users in this view."}</Empty>
      ) : (
        <DataTable columns={["User", "Signup", "Last active", "Sessions", "Projects", "Songs", "AI", "Exports", "Plan", "Paid", "Returning", "Active 2m"]}>
          {rows.map((user) => (
            <tr key={user.id} className="align-top">
              <td className="px-3 py-2">
                <UserLink id={user.id} email={user.email} />
                <p className="font-mono text-[11px] text-mdx-fg-subtle">{user.id}</p>
              </td>
              <td className="px-3 py-2 text-mdx-fg-muted">{formatWhen(user.createdAt)}</td>
              <td className="px-3 py-2 text-mdx-fg-muted">{formatWhen(user.lastActive)}</td>
              <td className="px-3 py-2 tabular-nums">{formatNumber(user.sessions)}</td>
              <td className="px-3 py-2 tabular-nums">{formatNumber(user.projects)}</td>
              <td className="px-3 py-2 tabular-nums">{formatNumber(user.songs)}</td>
              <td className="px-3 py-2 tabular-nums">{formatNumber(user.aiActions)}</td>
              <td className="px-3 py-2 tabular-nums">{formatNumber(user.exports)}</td>
              <td className="px-3 py-2">{user.plan}</td>
              <td className="px-3 py-2 tabular-nums">{formatUsdFromCents(user.amountPaidCents)}</td>
              <td className="px-3 py-2">{user.returning ? "Yes" : "No"}</td>
              <td className="px-3 py-2">{user.activeNow ? "Yes" : "No"}</td>
            </tr>
          ))}
        </DataTable>
      )}
    </>
  );
}

function compare(a: UserStat, b: UserStat, sort: SortKey): number {
  switch (sort) {
    case "active":
      return Date.parse(b.lastActive ?? "") - Date.parse(a.lastActive ?? "");
    case "songs":
      return b.songs - a.songs;
    case "ai":
      return b.aiActions - a.aiActions;
    case "paid":
      return (b.amountPaidCents ?? -1) - (a.amountPaidCents ?? -1);
    default:
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
  }
}

function SortLink({ href, sort, current, q, label }: { href: string; sort: SortKey; current: SortKey; q: string; label: string }) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  params.set("sort", sort);
  return (
    <Link href={`${href}?${params.toString()}`} className={current === sort ? "text-sm text-mdx-fg" : "text-sm text-mdx-fg-muted"}>
      {label}
    </Link>
  );
}
