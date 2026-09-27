import { ActivityCalendar } from "@/components/admin/activity-calendar";
import Link from "@/components/admin/admin-link";
import {
  ArrowUpRight,
  Activity,
  Clock3,
  Users,
  Sparkles,
  CreditCard,
  Gauge,
} from "lucide-react";
import {
  TrendChart,
  BreakdownChart,
} from "@/components/admin/analytics-charts";
import {
  DataTable,
  PageTitle,
  Section,
  Stat,
  UserLink,
  Warnings,
  WindowStats,
} from "@/components/admin/blocks";
import {
  formatCash,
  formatNumber,
  formatRate,
  formatUsdFromCents,
  formatWhen,
} from "@/lib/admin/format";
import { loadAnalytics, tableBlocked } from "@/lib/admin/load";
import { buildReport } from "@/lib/admin/metrics";

export default async function DashboardPage() {
  const loaded = await loadAnalytics();
  if (loaded.error) {
    return (
      <>
        <PageTitle
          title="Overview"
          description="How Melodex is being used, where it breaks, and whether people come back."
        />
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
  const projectsOk = !tableBlocked(loaded.warnings, "projects");
  const usageOk = usersOk && jobsOk && eventsOk && projectsOk;
  const activityOk = jobsOk && eventsOk;
  const trends = report.usage.songSeries.map((row, index) => ({
    date: row.date,
    songs: row.count,
    actions: report.usage.aiSeries[index]?.count ?? null,
  }));
  const signups = report.usage.songSeries.map((row) => ({
    date: row.date,
    users: loaded.facts.users.filter(
      (user) => user.createdAt.slice(0, 10) === row.date,
    ).length,
  }));

  return (
    <>
      <div className="mb-1 flex flex-wrap items-start justify-between gap-3">
        <PageTitle
          title="Welcome back."
          description="Here’s what’s happening across Melodex."
        />
        <span className="mt-2 flex items-center gap-2 rounded-full border border-mdx-border bg-white px-3 py-1.5 text-[11px] text-mdx-fg-muted">
          <Clock3 className="size-3.5" />
          Updated {formatWhen(report.generatedAt)} UTC
        </span>
      </div>
      <Warnings warnings={loaded.warnings} error={null} />
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          <div className="grid gap-3 md:grid-cols-3">
            <Stat
              label="Total users"
              value={
                usersOk ? formatNumber(report.totals.users) : "Unavailable"
              }
              hint="All registered accounts"
            />
            <Stat
              label="Songs · last 30 days"
              value={
                activityOk
                  ? formatNumber(report.totals.songs.month.current)
                  : "Unavailable"
              }
              delta={activityOk ? report.totals.songs.month.delta : undefined}
              hint="Last 30 days vs. previous period"
            />
            <Stat
              label="Catalog MRR"
              value={
                entitlementsOk
                  ? formatUsdFromCents(report.totals.catalogMrrCents)
                  : "Unavailable"
              }
              hint="Subscription value, not cash collected"
            />
          </div>
          <Section
            title="Creative activity"
            action={
              <Link
                href="/product/usage"
                className="text-xs text-mdx-fg-muted hover:text-mdx-fg"
              >
                View report <ArrowUpRight className="ml-1 inline size-3" />
              </Link>
            }
          >
            {activityOk ? (
              <TrendChart
                data={trends}
                series={[
                  { key: "songs", label: "Songs generated" },
                  { key: "actions", label: "AI actions" },
                ]}
              />
            ) : (
              <p className="text-sm text-mdx-fg-muted">
                Activity is unavailable until generation jobs and product events
                load.
              </p>
            )}
          </Section>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Link
              href="/product/funnel"
              className="rounded-2xl border border-mdx-border bg-white p-5 transition-colors hover:border-neutral-300"
            >
              <div className="flex items-center justify-between text-sm">
                <span>Activation rate</span>
                <ArrowUpRight className="size-4 text-mdx-fg-muted" />
              </div>
              <div className="mt-4 flex items-center gap-4">
                <span className="text-2xl font-normal tabular-nums">
                  {usageOk ? formatRate(report.totals.activation.rate) : "—"}
                </span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-neutral-200">
                  <div
                    className="h-full rounded-full bg-green-600"
                    style={{
                      width: `${usageOk ? (report.totals.activation.rate ?? 0) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>
              <p className="mt-3 text-[11px] text-mdx-fg-muted">
                Created a project and generated a song
              </p>
            </Link>
            <Link
              href="/users/active"
              className="rounded-2xl border border-mdx-border bg-white p-5 transition-colors hover:border-neutral-300"
            >
              <div className="flex items-center justify-between text-sm">
                <span>Active right now</span>
                <Activity className="size-4 text-mdx-fg-muted" />
              </div>
              <p className="mt-4 text-2xl tabular-nums">
                {presenceOk ? formatNumber(report.totals.activeNow) : "—"}
                <span className="ml-2 text-xs text-mdx-fg-muted">users</span>
              </p>
              <p className="mt-3 text-[11px] text-mdx-fg-muted">
                Seen in the last 2 minutes · Refresh to update
              </p>
            </Link>
          </div>
        </div>
        <div className="min-w-0 [&>section]:mt-0">
          <Section title="Activity calendar">
            {activityOk ? (
              <ActivityCalendar rows={trends} />
            ) : (
              <p className="text-sm text-mdx-fg-muted">
                Daily activity is unavailable.
              </p>
            )}
          </Section>
        </div>
      </div>
      <div className="mb-3 mt-8 flex items-center justify-between">
        <h2 className="text-lg font-medium">Workspace pulse</h2>
        <Link
          href="/reliability/health"
          className="rounded-lg border border-mdx-border bg-white px-3 py-2 text-xs"
        >
          System health ↗
        </Link>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {[
          {
            label: "Active users",
            value: usageOk ? formatNumber(report.totals.mau.current) : "—",
            icon: Users,
            note: "Last 30 days",
            href: "/product/retention",
          },
          {
            label: "AI actions",
            value: activityOk
              ? formatNumber(report.totals.aiActions.month.current)
              : "—",
            icon: Sparkles,
            note: "Last 30 days",
            href: "/ai/usage",
          },
          {
            label: "Paying users",
            value: entitlementsOk
              ? formatNumber(report.totals.payingUsers)
              : "—",
            icon: CreditCard,
            note: "Current plans",
            href: "/users/paying",
          },
          {
            label: "New signups",
            value: usersOk
              ? formatNumber(report.totals.newUsers.month.current)
              : "—",
            icon: Users,
            note: "Last 30 days",
            href: "/users",
          },
          {
            label: "In-flight jobs",
            value: jobsOk ? formatNumber(report.inFlightJobs) : "—",
            icon: Gauge,
            note: "At last refresh",
            href: "/ai/usage",
          },
        ].map(({ label, value, icon: Icon, note, href }) => (
          <Link
            key={label}
            href={href}
            className="rounded-xl border border-mdx-border bg-white p-4 transition-colors hover:border-neutral-300"
          >
            <div className="flex items-center gap-2 text-xs">
              <Icon className="size-4" />
              <span>{label}</span>
            </div>
            <div className="mt-3 flex items-baseline justify-between gap-2 border-t border-mdx-border pt-3">
              <span className="text-lg tabular-nums">{value}</span>
              <span className="text-[10px] text-mdx-fg-muted">{note}</span>
            </div>
          </Link>
        ))}
      </div>
      <div className="grid gap-x-4 lg:grid-cols-2">
        <Section
          title="Audience growth"
          action={
            <Link href="/users" className="text-xs text-mdx-fg-muted">
              View users ↗
            </Link>
          }
        >
          {usersOk ? (
            <TrendChart
              data={signups}
              series={[{ key: "users", label: "New users" }]}
            />
          ) : (
            <p className="text-sm text-mdx-fg-muted">
              User data is unavailable.
            </p>
          )}
        </Section>
        <Section
          title="Paid plan distribution"
          action={
            <Link href="/revenue" className="text-xs text-mdx-fg-muted">
              View revenue ↗
            </Link>
          }
        >
          {entitlementsOk ? (
            <BreakdownChart
              rows={report.revenue.byPlan.map((row) => ({
                label: row.plan,
                value: row.users,
              }))}
              label="Paid users"
            />
          ) : (
            <p className="text-sm text-mdx-fg-muted">
              Plan data is unavailable.
            </p>
          )}
        </Section>
      </div>
      <Section
        title="More metrics · growth, engagement & revenue"
        defaultOpen={false}
      >
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Stat
            label="Total users"
            value={usersOk ? formatNumber(report.totals.users) : "Unavailable"}
          />
          <Stat
            label="New users, 24h"
            value={
              usersOk
                ? formatNumber(report.totals.newUsers.day.current)
                : "Unavailable"
            }
            delta={usersOk ? report.totals.newUsers.day.delta : undefined}
          />
          <Stat
            label="New users, 7d"
            value={
              usersOk
                ? formatNumber(report.totals.newUsers.week.current)
                : "Unavailable"
            }
            delta={usersOk ? report.totals.newUsers.week.delta : undefined}
          />
          <Stat
            label="New users, 30d"
            value={
              usersOk
                ? formatNumber(report.totals.newUsers.month.current)
                : "Unavailable"
            }
            delta={usersOk ? report.totals.newUsers.month.delta : undefined}
          />
          <Stat
            label="Active in the last 2 minutes"
            value={
              presenceOk ? formatNumber(report.totals.activeNow) : "Unavailable"
            }
            hint="From presence heartbeats. This is not a live socket."
          />
          <Stat
            label="DAU"
            value={
              usageOk ? formatNumber(report.totals.dau.current) : "Unavailable"
            }
            delta={usageOk ? report.totals.dau.delta : undefined}
          />
          <Stat
            label="WAU"
            value={
              usageOk ? formatNumber(report.totals.wau.current) : "Unavailable"
            }
            delta={usageOk ? report.totals.wau.delta : undefined}
          />
          <Stat
            label="MAU"
            value={
              usageOk ? formatNumber(report.totals.mau.current) : "Unavailable"
            }
            delta={usageOk ? report.totals.mau.delta : undefined}
          />
          <Stat
            label="Returning users"
            value={
              usageOk ? formatNumber(report.totals.returning) : "Unavailable"
            }
            hint="Activity on two or more UTC days."
          />
          <Stat
            label="Activation"
            value={
              usageOk
                ? formatRate(report.totals.activation.rate)
                : "Unavailable"
            }
            hint={
              usageOk
                ? `${formatNumber(report.totals.activation.users)} created a project and generated a song`
                : undefined
            }
          />
          <Stat
            label="Paying users"
            value={
              entitlementsOk
                ? formatNumber(report.totals.payingUsers)
                : "Unavailable"
            }
            hint="Entitled paid plans."
          />
          <Stat
            label="Catalog MRR"
            value={
              entitlementsOk
                ? formatUsdFromCents(report.totals.catalogMrrCents)
                : "Unavailable"
            }
            hint="Entitled subscriptions × catalog price. Not cash collected."
          />
          <Stat
            label="Cash collected"
            value={
              billingOk ? formatCash(report.totals.cashAllTime) : "Unavailable"
            }
            hint="Only amounts present on Dodo billing events."
          />
          <Stat
            label="In-flight generation jobs"
            value={jobsOk ? formatNumber(report.inFlightJobs) : "Unavailable"}
          />
        </div>

        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          <WindowStats
            label="Songs generated"
            windows={report.totals.songs}
            unavailable={!usageOk}
          />
          <WindowStats
            label="AI actions"
            windows={report.totals.aiActions}
            unavailable={!usageOk}
          />
        </div>
      </Section>

      <Section
        title="Most active users, last 7 days"
        action={
          <Link
            href="/users?sort=active"
            className="text-xs font-medium text-neutral-800"
          >
            All users ↗
          </Link>
        }
      >
        {report.topUsers.length === 0 || !usageOk ? (
          <p className="text-sm text-mdx-fg-muted">
            {usageOk
              ? "No songs or AI actions in the last 7 days."
              : "Unavailable until generation jobs and product events both load."}
          </p>
        ) : (
          <DataTable
            columns={["User", "Songs", "AI actions", "Sessions", "Last active"]}
          >
            {report.topUsers.map((user) => (
              <tr key={user.id}>
                <td className="px-3 py-2">
                  <UserLink id={user.id} email={user.email} />
                </td>
                <td className="px-3 py-2 tabular-nums">
                  {formatNumber(user.songs)}
                </td>
                <td className="px-3 py-2 tabular-nums">
                  {formatNumber(user.aiActions)}
                </td>
                <td className="px-3 py-2 tabular-nums">
                  {eventsOk ? formatNumber(user.sessions) : "—"}
                </td>
                <td className="px-3 py-2 text-mdx-fg-muted">
                  {formatWhen(user.lastActive)}
                </td>
              </tr>
            ))}
          </DataTable>
        )}
      </Section>

      <Section title="Recent activity" defaultOpen={false}>
        {report.recent.length === 0 ? (
          <p className="text-sm text-mdx-fg-muted">No recorded activity yet.</p>
        ) : (
          <ul className="divide-y divide-mdx-border rounded-md border border-mdx-border">
            {report.recent.map((item) => (
              <li
                key={item.id}
                className="grid gap-1 px-3 py-2 text-sm sm:grid-cols-[9rem_1fr]"
              >
                <span className="text-mdx-fg-subtle">
                  {formatWhen(item.at)}
                </span>
                <details>
                  <summary className="flex items-center justify-between gap-2 font-medium">
                    {item.title}
                    <span className="text-xs text-neutral-800">Details</span>
                  </summary>
                  <div className="mt-2 space-y-1 break-words text-xs text-mdx-fg-muted">
                    {item.detail && <p>{item.detail}</p>}
                    <p>
                      Type: {item.kind}
                      {item.provider ? ` · Provider: ${item.provider}` : ""}
                    </p>
                    {item.error && <p className="text-red-700">{item.error}</p>}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title="About these numbers" defaultOpen={false}>
        <p className="text-sm leading-relaxed text-mdx-fg-muted">
          Changes compare with the previous period of the same length. Charts
          show daily UTC totals, including today. Sessions, exports, presence,
          and client errors are recorded only after instrumentation ships and
          are not backfilled. Refresh to load the latest snapshot; presence is
          not a live connection.
        </p>
      </Section>
    </>
  );
}
