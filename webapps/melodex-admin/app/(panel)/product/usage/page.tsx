import { Bars, PageTitle, Section, Stat, Warnings } from "@/components/admin/blocks";
import { formatDuration, formatNumber } from "@/lib/admin/format";
import { loadAnalytics, tableBlocked } from "@/lib/admin/load";
import { buildReport } from "@/lib/admin/metrics";

export default async function UsagePage() {
  const loaded = await loadAnalytics();
  if (loaded.error) {
    return (
      <>
        <PageTitle title="Usage" />
        <Warnings warnings={loaded.warnings} error={loaded.error} />
      </>
    );
  }
  const report = buildReport(loaded.facts);
  const ok = !tableBlocked(loaded.warnings, "generation_jobs") && !tableBlocked(loaded.warnings, "product_events");
  const projectsOk = !tableBlocked(loaded.warnings, "projects");

  return (
    <>
      <PageTitle title="Usage" description="Songs and projects come from generation jobs and project records, including history. Sessions and exports are recorded only after this instrumentation ships and are not backfilled." />
      <Warnings warnings={loaded.warnings} error={null} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Projects" value={projectsOk ? formatNumber(report.usage.projects) : "Unavailable"} />
        <Stat label="Projects edited" value={projectsOk ? formatNumber(report.usage.projectsEdited) : "Unavailable"} hint="Updated after they were created." />
        <Stat label="Songs, all time" value={ok ? formatNumber(report.totals.songs.allTime) : "Unavailable"} />
        <Stat label="Songs, 24h" value={ok ? formatNumber(report.totals.songs.day.current) : "Unavailable"} delta={ok ? report.totals.songs.day.delta : undefined} />
        <Stat label="Songs, 7d" value={ok ? formatNumber(report.totals.songs.week.current) : "Unavailable"} delta={ok ? report.totals.songs.week.delta : undefined} />
        <Stat label="Songs, 30d" value={ok ? formatNumber(report.totals.songs.month.current) : "Unavailable"} delta={ok ? report.totals.songs.month.delta : undefined} />
        <Stat label="AI edits" value={ok ? formatNumber(report.ai.byAction.find((row) => row.action === "project_edit")?.count ?? 0) : "Unavailable"} />
        <Stat label="Exports recorded" value={ok ? formatNumber(report.usage.exports) : "Unavailable"} />
        <Stat label="Stem exports recorded" value={ok ? formatNumber(report.usage.stemExports) : "Unavailable"} />
        <Stat label="Sessions recorded" value={ok ? formatNumber(report.usage.sessions) : "Unavailable"} />
        <Stat label="Average session" value={ok ? formatDuration(report.usage.averageSessionMs) : "Unavailable"} hint="Only sessions with both a start and an end." />
        <Stat label="Songs / MAU" value={ok && report.usage.songsPerActiveUser != null ? report.usage.songsPerActiveUser.toFixed(2) : "—"} />
        <Stat label="AI actions / MAU" value={ok && report.usage.aiPerActiveUser != null ? report.usage.aiPerActiveUser.toFixed(2) : "—"} />
      </div>
      <Section title="Songs, last 30 days">
        {ok ? <Bars rows={report.usage.songSeries.map((row) => ({ label: row.date, value: row.count }))} /> : <p className="text-sm text-mdx-fg-muted">Unavailable</p>}
      </Section>
    </>
  );
}
