import { DataTable, PageTitle, Section, Stat, UserLink, Warnings, WindowStats } from "@/components/admin/blocks";
import { formatCash, formatNumber, formatRate, formatUsdFromCents, formatWhen } from "@/lib/admin/format";
import { loadAnalytics, tableBlocked } from "@/lib/admin/load";
import { buildReport } from "@/lib/admin/metrics";

export default async function DashboardPage() {
  const loaded = await loadAnalytics();
  if (loaded.error) {
    return (
      <>
        <PageTitle title="Overview" description="How Melodex is being used, where it breaks, and whether people come back." />
        <Warnings warnings={loaded.warnings} error={loaded.error} />
      </>
    );
  }

  const report = buildReport(loaded.facts);
  const usersOk = !tableBlocked(loaded.warnings, "auth.users");
  const jobsOk = !tableBlocked(loaded.warnings, "generation_jobs");
  const eventsOk = !tableBlocked(loaded.warnings, "product_events");
  const presenceOk = !tableBlocked(loaded.warnings, "user_presence");
  const billingOk = !tableBlocked(loaded.warnings, "billing_events");
  const entitlementsOk = !tableBlocked(loaded.warnings, "user_entitlements");
  const usageOk = usersOk && jobsOk && eventsOk;

  return (
    <>
      <PageTitle title="Overview" description="Counts compare with the previous period of the same length. Times are UTC. Sessions, exports, presence, and client errors are recorded only after this instrumentation ships. They are not backfilled." />
      <Warnings warnings={loaded.warnings} error={null} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Total users" value={usersOk ? formatNumber(report.totals.users) : "Unavailable"} />
        <Stat label="New users, 24h" value={usersOk ? formatNumber(report.totals.newUsers.day.current) : "Unavailable"} delta={usersOk ? report.totals.newUsers.day.delta : undefined} />
        <Stat label="New users, 7d" value={usersOk ? formatNumber(report.totals.newUsers.week.current) : "Unavailable"} delta={usersOk ? report.totals.newUsers.week.delta : undefined} />
        <Stat label="New users, 30d" value={usersOk ? formatNumber(report.totals.newUsers.month.current) : "Unavailable"} delta={usersOk ? report.totals.newUsers.month.delta : undefined} />
        <Stat
          label="Active in the last 2 minutes"
          value={presenceOk ? formatNumber(report.totals.activeNow) : "Unavailable"}
          hint="From presence heartbeats. This is not a live socket."
        />
        <Stat label="DAU" value={usageOk ? formatNumber(report.totals.dau.current) : "Unavailable"} delta={usageOk ? report.totals.dau.delta : undefined} />
        <Stat label="WAU" value={usageOk ? formatNumber(report.totals.wau.current) : "Unavailable"} delta={usageOk ? report.totals.wau.delta : undefined} />
        <Stat label="MAU" value={usageOk ? formatNumber(report.totals.mau.current) : "Unavailable"} delta={usageOk ? report.totals.mau.delta : undefined} />
        <Stat label="Returning users" value={usageOk ? formatNumber(report.totals.returning) : "Unavailable"} hint="Activity on two or more UTC days." />
        <Stat
          label="Activation"
          value={usageOk ? formatRate(report.totals.activation.rate) : "Unavailable"}
          hint={usageOk ? `${formatNumber(report.totals.activation.users)} created a project and generated a song` : undefined}
        />
        <Stat label="Paying users" value={entitlementsOk ? formatNumber(report.totals.payingUsers) : "Unavailable"} hint="Entitled paid plans." />
        <Stat label="Catalog MRR" value={entitlementsOk ? formatUsdFromCents(report.totals.catalogMrrCents) : "Unavailable"} hint="Entitled subscriptions × catalog price. Not cash collected." />
        <Stat label="Cash collected" value={billingOk ? formatCash(report.totals.cashAllTime) : "Unavailable"} hint="Only amounts present on Dodo billing events." />
        <Stat label="In-flight generation jobs" value={jobsOk ? formatNumber(report.inFlightJobs) : "Unavailable"} />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <WindowStats label="Songs generated" windows={report.totals.songs} unavailable={!usageOk} />
        <WindowStats label="AI actions" windows={report.totals.aiActions} unavailable={!usageOk} />
      </div>

      <Section title="Most active users, last 7 days">
        {report.topUsers.length === 0 || !usageOk ? (
          <p className="text-sm text-mdx-fg-muted">{usageOk ? "No songs or AI actions in the last 7 days." : "Unavailable until generation jobs and product events both load."}</p>
        ) : (
          <DataTable columns={["User", "Songs", "AI actions", "Sessions", "Last active"]}>
            {report.topUsers.map((user) => (
              <tr key={user.id}>
                <td className="px-3 py-2"><UserLink id={user.id} email={user.email} /></td>
                <td className="px-3 py-2 tabular-nums">{formatNumber(user.songs)}</td>
                <td className="px-3 py-2 tabular-nums">{formatNumber(user.aiActions)}</td>
                <td className="px-3 py-2 tabular-nums">{eventsOk ? formatNumber(user.sessions) : "—"}</td>
                <td className="px-3 py-2 text-mdx-fg-muted">{formatWhen(user.lastActive)}</td>
              </tr>
            ))}
          </DataTable>
        )}
      </Section>

      <Section title="Recent activity">
        {report.recent.length === 0 ? (
          <p className="text-sm text-mdx-fg-muted">No recorded activity yet.</p>
        ) : (
          <ul className="divide-y divide-mdx-border rounded-md border border-mdx-border">
            {report.recent.map((item) => (
              <li key={item.id} className="grid gap-1 px-3 py-2 text-sm sm:grid-cols-[9rem_1fr]">
                <span className="text-mdx-fg-subtle">{formatWhen(item.at)}</span>
                <span>
                  {item.title}
                  {item.detail ? <span className="text-mdx-fg-muted"> · {item.detail}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
