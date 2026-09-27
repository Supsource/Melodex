import Link from "@/components/admin/admin-link";

import { Empty, PageTitle, Warnings } from "@/components/admin/blocks";
import { UserRows } from "./user-rows";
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
  const sort: SortKey =
    params.sort === "active" ||
    params.sort === "songs" ||
    params.sort === "ai" ||
    params.sort === "paid"
      ? params.sort
      : "created";
  const loaded = await loadAnalytics();
  const title =
    filter === "active"
      ? "Active in the last 2 minutes"
      : filter === "paying"
        ? "Paying users"
        : "All users";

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
  if (q)
    rows = rows.filter(
      (user) =>
        user.email?.toLowerCase().includes(q) ||
        user.id.toLowerCase().includes(q),
    );
  rows = [...rows].sort((a, b) => compare(a, b, sort));

  const base =
    filter === "active"
      ? "/users/active"
      : filter === "paying"
        ? "/users/paying"
        : "/users";

  return (
    <>
      <PageTitle
        title={title}
        description="Find people, understand their activity, and expand a row for more details."
      />
      <Warnings warnings={loaded.warnings} error={null} />
      <form
        className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-mdx-border bg-white p-4"
        action={base}
      >
        <input
          name="q"
          aria-label="Search by email or user id"
          defaultValue={q}
          placeholder="Email or user id"
          className="w-64 rounded-md border border-mdx-border bg-mdx-bg-elevated px-3 py-1.5 text-sm outline-none focus:border-mdx-accent"
        />
        <input type="hidden" name="sort" value={sort} />
        <button
          className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white"
          type="submit"
        >
          Search
        </button>
        <SortLink
          href={base}
          sort="created"
          current={sort}
          q={q}
          label="Signup"
        />
        <SortLink
          href={base}
          sort="active"
          current={sort}
          q={q}
          label="Last active"
        />
        <SortLink href={base} sort="songs" current={sort} q={q} label="Songs" />
        <SortLink href={base} sort="ai" current={sort} q={q} label="AI" />
        <SortLink href={base} sort="paid" current={sort} q={q} label="Paid" />
      </form>
      {rows.length === 0 ? (
        <Empty>
          {q ? "No users match that search." : "No users in this view."}
        </Empty>
      ) : (
        <UserRows key={`${filter}-${q}-${sort}`} rows={rows} />
      )}
    </>
  );
}

function compare(a: UserStat, b: UserStat, sort: SortKey): number {
  switch (sort) {
    case "active":
      return (
        (b.lastActive ? Date.parse(b.lastActive) : 0) -
        (a.lastActive ? Date.parse(a.lastActive) : 0)
      );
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

function SortLink({
  href,
  sort,
  current,
  q,
  label,
}: {
  href: string;
  sort: SortKey;
  current: SortKey;
  q: string;
  label: string;
}) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  params.set("sort", sort);
  return (
    <Link
      href={`${href}?${params.toString()}`}
      className={
        current === sort
          ? "rounded-lg bg-neutral-100 px-3 py-2 text-xs font-medium text-neutral-800"
          : "rounded-lg px-3 py-2 text-xs text-mdx-fg-muted hover:bg-neutral-50"
      }
    >
      {label}
    </Link>
  );
}
