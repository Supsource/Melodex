import Link from "@/components/admin/admin-link";
import {
  ArrowDown,
  ArrowUp,
  Download,
  FolderPlus,
  LogIn,
  Sparkles,
  Trash2,
  UserPlus,
} from "lucide-react";

import { ProductPanel } from "@/components/ui/page-chrome";
import type { ActivityEvent } from "@/lib/admin/types";

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  signup: UserPlus,
  login: LogIn,
  project_created: FolderPlus,
  ai_generation: Sparkles,
  export: Download,
  plan_upgrade: ArrowUp,
  plan_downgrade: ArrowDown,
  project_deleted: Trash2,
};

const COLORS: Record<string, string> = {
  signup: "text-green-400",
  login: "text-mdx-accent",
  project_created: "text-green-400",
  ai_generation: "text-mdx-accent",
  export: "text-green-400",
  plan_upgrade: "text-green-400",
  plan_downgrade: "text-red-400",
  project_deleted: "text-red-400",
};

function formatEventDescription(event: ActivityEvent): string {
  const userName =
    event.user?.full_name ?? event.user?.email?.split("@")[0] ?? "Someone";

  switch (event.event_type) {
    case "signup":
      return `${userName} signed up`;
    case "login":
      return `${userName} logged in`;
    case "project_created":
      return `${userName} created a project`;
    case "ai_generation":
      return `${userName} used AI generation`;
    case "export":
      return `${userName} exported a file`;
    case "plan_upgrade":
      return `${userName} upgraded their plan`;
    case "plan_downgrade":
      return `${userName} downgraded their plan`;
    case "project_deleted":
      return `${userName} deleted a project`;
    default:
      return `${userName} performed ${event.event_type.replace(/_/g, " ")}`;
  }
}

function timeAgo(dateStr: string): string {
  const now = Date.now();
  const then = new Date(dateStr).getTime();
  const diffMs = now - then;
  const diffMin = Math.floor(diffMs / 60000);
  const diffHr = Math.floor(diffMs / 3600000);
  const diffDay = Math.floor(diffMs / 86400000);

  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  if (diffHr < 24) return `${diffHr}h ago`;
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(dateStr).toLocaleDateString();
}

export function AdminActivityFeed({
  events,
}: {
  events: ActivityEvent[];
}) {
  if (!events.length) {
    return (
      <ProductPanel>
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-medium text-mdx-fg">
              Recent activity
            </h2>
            <p className="mt-1 text-sm text-mdx-fg-muted">
              Platform-wide events
            </p>
          </div>
        </div>
        <div className="flex h-32 items-center justify-center text-sm text-mdx-fg-muted">
          No activity recorded yet
        </div>
      </ProductPanel>
    );
  }

  return (
    <ProductPanel>
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-medium text-mdx-fg">Recent activity</h2>
          <p className="mt-1 text-sm text-mdx-fg-muted">
            Platform-wide events
          </p>
        </div>
        <Link
          href="/activity"
          className="text-sm text-mdx-fg-muted transition-colors hover:text-mdx-fg"
        >
          View all
        </Link>
      </div>

      <div className="space-y-1">
        {events.slice(0, 10).map((event) => {
          const Icon = ICONS[event.event_type] ?? Sparkles;
          const colorClass = COLORS[event.event_type] ?? "text-mdx-fg-muted";

          return (
            <div
              key={event.id}
              className="flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-mdx-bg-subtle/50"
            >
              <div
                className={`flex size-8 shrink-0 items-center justify-center rounded-lg bg-mdx-bg-subtle ${colorClass}`}
              >
                <Icon className="size-3.5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-mdx-fg">
                  {formatEventDescription(event)}
                </p>
              </div>
              <span className="shrink-0 text-xs text-mdx-fg-subtle">
                {timeAgo(event.created_at)}
              </span>
            </div>
          );
        })}
      </div>
    </ProductPanel>
  );
}
