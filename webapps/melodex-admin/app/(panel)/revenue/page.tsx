import { DataTable, PageTitle, Stat, UserLink, Warnings } from "@/components/admin/blocks";
import { formatCash, formatNumber, formatUsdFromCents, formatWhen } from "@/lib/admin/format";
import { loadAnalytics, tableBlocked } from "@/lib/admin/load";
import { buildReport } from "@/lib/admin/metrics";

export default async function RevenuePage() {
  const loaded = await loadAnalytics();
  if (loaded.error) {
    return (
      <>
        <PageTitle title="Payments" />
        <Warnings warnings={loaded.warnings} error={loaded.error} />
      </>
    );
  }
  const billingOk = !tableBlocked(loaded.warnings, "billing_events") && !tableBlocked(loaded.warnings, "user_entitlements");
  const report = buildReport(loaded.facts);

  return (
    <>
      <PageTitle
        title="Payments"
        description="Catalog MRR is the current entitled plan price. Cash collected is only a charge amount stored on a Dodo billing event. Those are different numbers."
      />
      <Warnings warnings={loaded.warnings} error={null} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Catalog MRR" value={formatUsdFromCents(report.revenue.catalogMrrCents)} hint="Not cash collected." />
        <Stat label="Cash collected, all time" value={billingOk ? formatCash(report.revenue.cashAllTime) : "Unavailable"} />
        <Stat label="Cash collected, 24h" value={billingOk ? formatCash(report.revenue.cashToday) : "Unavailable"} />
        <Stat label="Cash collected, 30d" value={billingOk ? formatCash(report.revenue.cashMonth) : "Unavailable"} />
        <Stat label="Paying users" value={formatNumber(report.revenue.payingUsers)} />
        <Stat label="New paying users, 30d" value={billingOk ? formatNumber(report.revenue.newPayingUsers.current) : "Unavailable"} delta={billingOk ? report.revenue.newPayingUsers.delta : undefined} />
        <Stat label="Cancellations recorded" value={billingOk ? formatNumber(report.revenue.cancellations) : "Unavailable"} hint="subscription.cancelled events." />
        <Stat label="Scheduled to cancel" value={formatNumber(report.revenue.scheduledCancellations)} />
        <Stat
          label="Refund events"
          value={billingOk ? formatNumber(report.revenue.refunds.count) : "Unavailable"}
          hint={billingOk && report.revenue.refunds.cents == null ? "A refund event is missing an amount." : billingOk ? formatUsdFromCents(report.revenue.refunds.cents) : undefined}
        />
      </div>
      <h2 className="mb-2 mt-8 text-sm font-medium">Catalog value by plan</h2>
      {report.revenue.byPlan.length === 0 ? (
        <p className="text-sm text-mdx-fg-muted">No entitled paid plans.</p>
      ) : (
        <DataTable columns={["Plan", "Users", "Catalog MRR"]}>
          {report.revenue.byPlan.map((row) => (
            <tr key={row.plan}>
              <td className="px-3 py-2">{row.plan}</td>
              <td className="px-3 py-2 tabular-nums">{formatNumber(row.users)}</td>
              <td className="px-3 py-2 tabular-nums">{formatUsdFromCents(row.catalogCents)}</td>
            </tr>
          ))}
        </DataTable>
      )}
      <h2 className="mb-2 mt-8 text-sm font-medium">Paying users</h2>
      {report.revenue.payers.length === 0 ? (
        <p className="text-sm text-mdx-fg-muted">No paying users.</p>
      ) : (
        <DataTable columns={["User", "Plan", "Signed up", "Amount paid", "Status"]}>
          {report.revenue.payers.map((user) => (
            <tr key={user.id}>
              <td className="px-3 py-2"><UserLink id={user.id} email={user.email} /></td>
              <td className="px-3 py-2">{user.plan}</td>
              <td className="px-3 py-2 text-mdx-fg-muted">{formatWhen(user.createdAt)}</td>
              <td className="px-3 py-2 tabular-nums">{formatUsdFromCents(user.amountPaidCents)}</td>
              <td className="px-3 py-2">Entitled</td>
            </tr>
          ))}
        </DataTable>
      )}
    </>
  );
}
