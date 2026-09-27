import Link from "@/components/admin/admin-link";
import { notFound } from "next/navigation";

import { PageTitle, Stat, Warnings } from "@/components/admin/blocks";
import { formatNumber, formatUsdFromCents, formatWhen } from "@/lib/admin/format";
import { loadAnalytics } from "@/lib/admin/load";
import { actionLabel, buildReport, timelineFor } from "@/lib/admin/metrics";

export default async function UserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const loaded = await loadAnalytics();
  if (loaded.error) {
    return (
      <>
        <PageTitle title="User" />
        <Warnings warnings={loaded.warnings} error={loaded.error} />
      </>
    );
  }
  const report = buildReport(loaded.facts);
  const user = report.users.find((row) => row.id === id);
  if (!user) notFound();
  const timeline = timelineFor(loaded.facts, id);

  return (
    <>
      <PageTitle title={user.email || user.id} description={user.id} />
      <Link href="/users" className="mb-4 inline-block text-sm text-mdx-fg-muted hover:text-mdx-fg">
        All users
      </Link>
      <Warnings warnings={loaded.warnings} error={null} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Plan" value={user.plan} hint={user.paying ? "Paying" : "Not a paid plan"} />
        <Stat label="Songs" value={formatNumber(user.songs)} />
        <Stat label="AI actions" value={formatNumber(user.aiActions)} />
        <Stat label="Projects" value={formatNumber(user.projects)} />
        <Stat label="Recorded sessions" value={formatNumber(user.sessions)} />
        <Stat label="Exports recorded" value={formatNumber(user.exports)} />
        <Stat label="Amount paid" value={formatUsdFromCents(user.amountPaidCents)} hint="Confirmed Dodo charges only. Same figure as lifetime cash we can see." />
        <Stat label="Active in the last 2 minutes" value={user.activeNow ? "Yes" : "No"} />
        <Stat label="Returning" value={user.returning ? "Yes" : "No"} />
        <Stat label="Last active" value={formatWhen(user.lastActive)} />
        <Stat label="Last AI action" value={formatWhen(user.lastAi)} />
        <Stat label="Signed up" value={formatWhen(user.createdAt)} />
      </div>

      <h2 className="mb-2 mt-8 text-sm font-medium">Activity</h2>
      {timeline.length === 0 ? (
        <p className="text-sm text-mdx-fg-muted">No activity recorded for this user.</p>
      ) : (
        <ul className="divide-y divide-mdx-border rounded-md border border-mdx-border">
          {timeline.map((item) => (
            <li key={item.id} className="grid gap-1 px-3 py-2 text-sm md:grid-cols-[9rem_1fr]">
              <span className="text-mdx-fg-subtle">{formatWhen(item.at)}</span>
              <div>
                <p>{item.title}</p>
                <p className="text-xs text-mdx-fg-muted">
                  {[
                    item.action ? actionLabel(item.action) : null,
                    item.provider,
                    item.projectId ? `project ${item.projectId}` : null,
                    item.latencyMs != null ? `${item.latencyMs} ms` : null,
                    item.success == null ? null : item.success ? "success" : "failed",
                    item.error,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {item.detail ? <p className="mt-1 text-mdx-fg-muted">{item.detail}</p> : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
