import {
  DataTable,
  PageTitle,
  Section,
  Warnings,
} from "@/components/admin/blocks";
import { formatNumber, formatWhen } from "@/lib/admin/format";
import { loadAnalytics, tableBlocked } from "@/lib/admin/load";
import { buildReport } from "@/lib/admin/metrics";

export default async function AiErrorsPage() {
  const loaded = await loadAnalytics();
  if (loaded.error) {
    return (
      <>
        <PageTitle title="AI errors" />
        <Warnings warnings={loaded.warnings} error={loaded.error} />
      </>
    );
  }
  const ok =
    !tableBlocked(loaded.warnings, "generation_jobs") &&
    !tableBlocked(loaded.warnings, "product_events");
  const groups = buildReport(loaded.facts).errors.filter(
    (group) =>
      group.source !== "client" &&
      group.source !== "renderer" &&
      group.source !== "export" &&
      group.source !== "main" &&
      group.source !== "payment",
  );

  return (
    <>
      <PageTitle
        title="AI errors"
        description="Failed generation jobs and failed chat, Lyria, or transcription calls. Identical messages are grouped."
      />
      <Warnings warnings={loaded.warnings} error={null} />
      <Section title="Recorded failures">
        {!ok ? (
          <p className="text-sm text-mdx-fg-muted">Unavailable</p>
        ) : groups.length === 0 ? (
          <p className="text-sm text-mdx-fg-muted">No AI failures recorded.</p>
        ) : (
          <DataTable
            columns={["Error", "Source", "Users", "Occurrences", "Last seen"]}
          >
            {groups.map((group) => (
              <tr key={group.key}>
                <td className="px-3 py-2">
                  {group.title}
                  <p className="text-xs text-mdx-fg-subtle">{group.message}</p>
                </td>
                <td className="px-3 py-2">{group.source}</td>
                <td className="px-3 py-2 tabular-nums">
                  {formatNumber(group.users)}
                </td>
                <td className="px-3 py-2 tabular-nums">
                  {formatNumber(group.occurrences)}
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
