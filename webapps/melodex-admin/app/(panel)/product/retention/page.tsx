import {
  DataTable,
  PageTitle,
  Section,
  Stat,
  Warnings,
} from "@/components/admin/blocks";
import { formatNumber, formatRate } from "@/lib/admin/format";
import { loadAnalytics, tableBlocked } from "@/lib/admin/load";
import { buildReport } from "@/lib/admin/metrics";

export default async function RetentionPage() {
  const loaded = await loadAnalytics();
  if (loaded.error) {
    return (
      <>
        <PageTitle title="Retention" />
        <Warnings warnings={loaded.warnings} error={loaded.error} />
      </>
    );
  }
  const ok =
    !tableBlocked(loaded.warnings, "generation_jobs") &&
    !tableBlocked(loaded.warnings, "product_events");
  const report = buildReport(loaded.facts);
  const rates = [
    ["D1", report.retention.d1],
    ["D7", report.retention.d7],
    ["D30", report.retention.d30],
  ] as const;

  return (
    <>
      <PageTitle
        title="Retention"
        description="A user is retained on day N if they have project, generation, or product-event activity on that UTC day. Weeks that have not finished are left blank."
      />
      <Warnings warnings={loaded.warnings} error={null} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="New users, 7d"
          value={formatNumber(report.totals.newUsers.week.current)}
        />
        <Stat
          label="Returning"
          value={ok ? formatNumber(report.totals.returning) : "Unavailable"}
        />
        <Stat
          label="DAU"
          value={ok ? formatNumber(report.totals.dau.current) : "Unavailable"}
          delta={ok ? report.totals.dau.delta : undefined}
        />
        <Stat
          label="WAU"
          value={ok ? formatNumber(report.totals.wau.current) : "Unavailable"}
        />
        <Stat
          label="MAU"
          value={ok ? formatNumber(report.totals.mau.current) : "Unavailable"}
        />
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        {rates.map(([label, rate]) => (
          <Stat
            key={label}
            label={label}
            value={ok ? formatRate(rate?.rate ?? null) : "Unavailable"}
            hint={
              ok && rate
                ? `${formatNumber(rate.retained)} of ${formatNumber(rate.eligible)} eligible`
                : ok
                  ? "No users are old enough for this window."
                  : undefined
            }
          />
        ))}
      </div>
      <Section title="Signup cohorts · retention by week">
        <p className="mb-4 text-xs text-mdx-fg-muted">
          Darker cells indicate higher retention. Unfinished weeks stay blank.
        </p>
        {!ok ? (
          <p className="text-sm text-mdx-fg-muted">Unavailable</p>
        ) : report.retention.cohorts.length === 0 ? (
          <p className="text-sm text-mdx-fg-muted">No signups yet.</p>
        ) : (
          <DataTable
            columns={[
              "Signup week",
              "Users",
              "Week 1",
              "Week 2",
              "Week 3",
              "Week 4",
            ]}
          >
            {report.retention.cohorts.map((row) => (
              <tr key={row.week}>
                <td className="px-3 py-2">{row.week}</td>
                <td className="px-3 py-2 tabular-nums">
                  {formatNumber(row.size)}
                </td>
                {row.weeks.map((rate, index) => (
                  <td
                    key={index}
                    className="px-3 py-2 text-center font-medium tabular-nums"
                    style={
                      rate == null
                        ? undefined
                        : {
                            backgroundColor: `rgba(37, 99, 235, ${0.06 + rate * 0.74})`,
                            color: rate > 0.55 ? "#fff" : "#1e3a8a",
                          }
                    }
                  >
                    {formatRate(rate)}
                  </td>
                ))}
              </tr>
            ))}
          </DataTable>
        )}
      </Section>
    </>
  );
}
