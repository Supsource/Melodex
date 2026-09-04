"use client";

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

const EVENT_LABELS: Record<string, string> = {
  signup: "Signed up",
  login: "Logged in",
  project_created: "Project created",
  ai_generation: "AI generation",
  export: "Exported",
  plan_upgrade: "Plan upgraded",
  plan_downgrade: "Plan downgraded",
  project_deleted: "Project deleted",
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

function formatEvent(event: ActivityEvent): string {
  const name =
    event.user?.full_name ?? event.user?.email?.split("@")[0] ?? "Someone";
  return `${name} — ${EVENT_LABELS[event.event_type] ?? event.event_type.replace(/_/g, " ")}`;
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

export function AdminActivityList({
  events,
  total,
  page,
  pageSize,
  eventType,
}: {
  events: ActivityEvent[];
  total: number;
  page: number;
  pageSize: number;
  eventType: string;
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  function buildHref(p: number, et: string) {
    const params = new URLSearchParams();
    params.set("page", String(p));
    if (et !== "all") params.set("type", et);
    return `/activity?${params.toString()}`;
  }

  return (
    <ProductPanel className="p-0 overflow-hidden">
      {events.length === 0 ? (
        <div className="flex h-40 items-center justify-center text-sm text-mdx-fg-muted">
          No activity events recorded
        </div>
      ) : (
        <div className="divide-y divide-mdx-border/50">
          {events.map((event) => {
            const Icon = ICONS[event.event_type] ?? Sparkles;
            const color = COLORS[event.event_type] ?? "text-mdx-fg-muted";

            return (
              <div
                key={event.id}
                className="flex items-center gap-4 px-6 py-3 transition-colors hover:bg-mdx-bg-subtle/30"
              >
                <div
                  className={`flex size-9 shrink-0 items-center justify-center rounded-lg bg-mdx-bg-subtle ${color}`}
                >
                  <Icon className="size-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-mdx-fg">
                    {formatEvent(event)}
                  </p>
                  {event.user?.email && (
                    <p className="truncate text-xs text-mdx-fg-subtle">
                      {event.user.email}
                    </p>
                  )}
                </div>
                <span className="shrink-0 text-xs text-mdx-fg-subtle">
                  {timeAgo(event.created_at)}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-mdx-border/50 px-6 py-3 text-sm">
          <p className="text-mdx-fg-muted">
            Page {page} of {totalPages}
          </p>
          <div className="flex gap-2">
            {page > 1 && (
              <a
                href={buildHref(page - 1, eventType)}
                className="rounded-lg border border-mdx-border px-3 py-1.5 text-mdx-fg-muted transition-colors hover:border-mdx-border-strong hover:text-mdx-fg"
              >
                Previous
              </a>
            )}
            {page < totalPages && (
              <a
                href={buildHref(page + 1, eventType)}
                className="rounded-lg border border-mdx-border px-3 py-1.5 text-mdx-fg-muted transition-colors hover:border-mdx-border-strong hover:text-mdx-fg"
              >
                Next
              </a>
            )}
          </div>
        </div>
      )}
    </ProductPanel>
  );
}
