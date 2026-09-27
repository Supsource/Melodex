import { BreakdownChart } from "@/components/admin/analytics-charts";
import {
  DataTable,
  PageTitle,
  Section,
  Warnings,
} from "@/components/admin/blocks";
import { formatNumber, formatRate } from "@/lib/admin/format";
import { loadAnalytics, tableBlocked } from "@/lib/admin/load";
import { buildReport } from "@/lib/admin/metrics";

export default async function FunnelPage() {
  const loaded = await loadAnalytics();
  if (loaded.error) {
    return (
      <>
        <PageTitle title="Funnel" />
        <Warnings warnings={loaded.warnings} error={loaded.error} />
      </>
    );
  }
  const ok =
    !tableBlocked(loaded.warnings, "auth.users") &&
    !tableBlocked(loaded.warnings, "generation_jobs") &&
    !tableBlocked(loaded.warnings, "product_events") &&
    !tableBlocked(loaded.warnings, "projects");
  const report = buildReport(loaded.facts);

  return (
    <>
      <PageTitle
        title="Funnel"
        description="Each step is the users from the previous step who also reached this one. Returned and paid are measured from multiple songs, not from export, because older exports were not recorded."
      />
      <Warnings warnings={loaded.warnings} error={null} />
      <Section title="Conversion by milestone">
        {ok ? (
          <BreakdownChart
            rows={report.funnel.map((step) => ({
              label: step.label,
              value: step.count,
            }))}
          />
        ) : (
          <p className="text-sm text-mdx-fg-muted">
            Funnel data is unavailable.
          </p>
        )}
      </Section>
      <Section title="Step-by-step breakdown">
        {!ok ? (
          <p className="text-sm text-mdx-fg-muted">
            Unavailable until users, projects, generation jobs, and product
            events all load.
          </p>
        ) : (
          <DataTable columns={["Step", "Users", "From previous", "Lost"]}>
            {report.funnel.map((step) => (
              <tr key={step.id}>
                <td className="px-3 py-2">
                  {step.label}
                  {step.note ? (
                    <p className="mt-1 text-xs text-mdx-fg-subtle">
                      {step.note}
                    </p>
                  ) : null}
                </td>
                <td className="px-3 py-2 tabular-nums">
                  {formatNumber(step.count)}
                </td>
                <td className="px-3 py-2 tabular-nums">
                  {formatRate(step.fromPrevious)}
                </td>
                <td className="px-3 py-2 tabular-nums">
                  {step.lost == null ? "—" : formatNumber(step.lost)}
                </td>
              </tr>
            ))}
          </DataTable>
        )}
      </Section>
    </>
  );
}
