import { Bars, DataTable, PageTitle, Section, Stat, UserLink, Warnings } from "@/components/admin/blocks";
import { formatNumber, formatWhen } from "@/lib/admin/format";
import { loadAnalytics, tableBlocked } from "@/lib/admin/load";
import { actionLabel, buildReport } from "@/lib/admin/metrics";

export default async function AiUsagePage() {
  const loaded = await loadAnalytics();
  if (loaded.error) {
    return (
      <>
        <PageTitle title="AI usage" />
        <Warnings warnings={loaded.warnings} error={loaded.error} />
      </>
    );
  }
  const ok = !tableBlocked(loaded.warnings, "generation_jobs") && !tableBlocked(loaded.warnings, "product_events");
  const report = buildReport(loaded.facts);

  return (
    <>
      <PageTitle
        title="AI usage"
        description="Metered generations are counted from generation jobs. Chat, Lyria, and transcription are counted from product events. A job is never also counted as an event."
      />
      <Warnings warnings={loaded.warnings} error={null} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="24h" value={ok ? formatNumber(report.totals.aiActions.day.current) : "Unavailable"} delta={ok ? report.totals.aiActions.day.delta : undefined} />
        <Stat label="7d" value={ok ? formatNumber(report.totals.aiActions.week.current) : "Unavailable"} delta={ok ? report.totals.aiActions.week.delta : undefined} />
        <Stat label="30d" value={ok ? formatNumber(report.totals.aiActions.month.current) : "Unavailable"} delta={ok ? report.totals.aiActions.month.delta : undefined} />
        <Stat label="Successful" value={ok ? formatNumber(report.ai.successful) : "Unavailable"} />
        <Stat label="Failed" value={ok ? formatNumber(report.ai.failed) : "Unavailable"} />
        <Stat label="Average latency" value={ok && report.ai.averageLatencyMs != null ? `${formatNumber(report.ai.averageLatencyMs)} ms` : "—"} hint="Only actions that recorded a start and finish." />
        <Stat label="AI cost" value="Not tracked" hint="No provider cost is stored." />
      </div>
      <Section title="By recorded action">
        {!ok ? (
          <p className="text-sm text-mdx-fg-muted">Unavailable</p>
        ) : report.ai.byAction.length === 0 ? (
          <p className="text-sm text-mdx-fg-muted">No AI actions recorded.</p>
        ) : (
          <DataTable columns={["Action", "Count"]}>
            {report.ai.byAction.map((row) => (
              <tr key={row.action}>
                <td className="px-3 py-2">{actionLabel(row.action)}</td>
                <td className="px-3 py-2 tabular-nums">{formatNumber(row.count)}</td>
              </tr>
            ))}
          </DataTable>
        )}
        <p className="mt-2 text-xs text-mdx-fg-subtle">Tempo, key, and remix are not separate action types. Those prompts are included in AI edit when the job was billed as an edit.</p>
      </Section>
      <Section title="Provider or model">
        {ok && report.ai.byProvider.length > 0 ? (
          <DataTable columns={["Provider", "Count"]}>
            {report.ai.byProvider.map((row) => (
              <tr key={row.provider}>
                <td className="px-3 py-2">{row.provider}</td>
                <td className="px-3 py-2 tabular-nums">{formatNumber(row.count)}</td>
              </tr>
            ))}
          </DataTable>
        ) : (
          <p className="text-sm text-mdx-fg-muted">{ok ? "No provider data yet." : "Unavailable"}</p>
        )}
      </Section>
      <Section title="AI actions, last 30 days">
        {ok ? <Bars rows={report.usage.aiSeries.map((row) => ({ label: row.date, value: row.count }))} /> : null}
      </Section>
      <Section title="Users with the most AI actions">
        {ok && report.ai.topUsers.some((user) => user.aiActions > 0) ? (
          <DataTable columns={["User", "AI actions", "Songs", "Last AI"]}>
            {report.ai.topUsers.filter((user) => user.aiActions > 0).map((user) => (
              <tr key={user.id}>
                <td className="px-3 py-2"><UserLink id={user.id} email={user.email} /></td>
                <td className="px-3 py-2 tabular-nums">{formatNumber(user.aiActions)}</td>
                <td className="px-3 py-2 tabular-nums">{formatNumber(user.songs)}</td>
                <td className="px-3 py-2 text-mdx-fg-muted">{formatWhen(user.lastAi)}</td>
              </tr>
            ))}
          </DataTable>
        ) : (
          <p className="text-sm text-mdx-fg-muted">{ok ? "No AI actions yet." : "Unavailable"}</p>
        )}
      </Section>
    </>
  );
}
