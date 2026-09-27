import {
  DataTable,
  PageTitle,
  Section,
  Warnings,
} from "@/components/admin/blocks";
import { formatNumber, formatWhen } from "@/lib/admin/format";
import { loadAnalytics, tableBlocked } from "@/lib/admin/load";
import { buildReport } from "@/lib/admin/metrics";

export default async function ErrorsPage() {
  const loaded = await loadAnalytics();
  if (loaded.error) {
    return (
      <>
        <PageTitle title="Errors" />
        <Warnings warnings={loaded.warnings} error={loaded.error} />
      </>
    );
  }
  const ok =
    !tableBlocked(loaded.warnings, "generation_jobs") &&
    !tableBlocked(loaded.warnings, "product_events");
  const groups = buildReport(loaded.facts).errors;

  return (
    <>
      <PageTitle
        title="Errors"
        description="Grouped failures from generation jobs, AI calls, client error reports, and Dodo subscription.failed events. This is not crash analytics. Client errors start when the desktop app reports them and are not backfilled. Playback failures and authentication failures are not tracked."
      />
      <Warnings warnings={loaded.warnings} error={null} />
      <Section title="Coverage and limitations" defaultOpen={false}>
        <ul className="space-y-1 text-sm text-mdx-fg-muted">
          <li>Authentication failures: not tracked.</li>
          <li>Playback failures: not tracked.</li>
          <li>
            App crashes: not tracked. Renderer and main-process exceptions are
            stored as client errors when the desktop app reports them.
          </li>
          <li>Backend request logs are not imported into this table.</li>
        </ul>
      </Section>
      <Section title="Recorded failures">
        {!ok ? (
          <p className="text-sm text-mdx-fg-muted">Unavailable</p>
        ) : groups.length === 0 ? (
          <p className="text-sm text-mdx-fg-muted">No grouped errors yet.</p>
        ) : (
          <DataTable
            columns={[
              "Error",
              "Users",
              "Occurrences",
              "Sessions",
              "First seen",
              "Last seen",
            ]}
          >
            {groups.map((group) => (
              <tr key={group.key}>
                <td className="px-3 py-2">
                  {group.title}
                  <p className="text-xs text-mdx-fg-subtle">
                    {group.source} · {group.message}
                  </p>
                </td>
                <td className="px-3 py-2 tabular-nums">
                  {formatNumber(group.users)}
                </td>
                <td className="px-3 py-2 tabular-nums">
                  {formatNumber(group.occurrences)}
                </td>
                <td className="px-3 py-2 tabular-nums">
                  {formatNumber(group.sessions)}
                </td>
                <td className="px-3 py-2 text-mdx-fg-muted">
                  {formatWhen(group.firstSeen)}
                </td>
                <td className="px-3 py-2 text-mdx-fg-muted">
                  {formatWhen(group.lastSeen)}
                </td>
              </tr>
            ))}
          </DataTable>
        )}
      </Section>
    </>
  );
}
