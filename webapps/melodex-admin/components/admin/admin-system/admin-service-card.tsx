"use client";

import { ProductPanel } from "@/components/ui/page-chrome";
import type { ServiceHealth } from "@/lib/admin/types";
import { SERVICES } from "@/lib/admin/types";

const STATUS_STYLES: Record<
  string,
  { dot: string; bg: string; text: string; label: string }
> = {
  healthy: {
    dot: "bg-green-400",
    bg: "bg-green-500/10",
    text: "text-green-400",
    label: "Healthy",
  },
  degraded: {
    dot: "bg-yellow-400",
    bg: "bg-yellow-500/10",
    text: "text-yellow-400",
    label: "Degraded",
  },
  down: {
    dot: "bg-red-400",
    bg: "bg-red-500/10",
    text: "text-red-400",
    label: "Down",
  },
  unknown: {
    dot: "bg-mdx-fg-subtle",
    bg: "bg-mdx-bg-subtle",
    text: "text-mdx-fg-subtle",
    label: "Unknown",
  },
};

function formatTimeAgo(dateStr: string): string {
  const now = Date.now();
  const then = new Date(dateStr).getTime();
  const diffMs = now - then;
  const diffMin = Math.floor(diffMs / 60000);

  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

function ServiceCard({ health }: { health: ServiceHealth }) {
  const style = STATUS_STYLES[health.status] ?? STATUS_STYLES.unknown;
  const displayName =
    SERVICES.find((s) => s.key === health.service_name)?.name ??
    health.service_name;

  return (
    <ProductPanel className="p-0 overflow-hidden">
      <div className={`px-6 py-4 ${style.bg}`}>
        <div className="flex items-center gap-2">
          <div className={`size-2 rounded-full ${style.dot}`} />
          <h3 className="font-medium text-mdx-fg">{displayName}</h3>
        </div>
        <div className="mt-3 flex items-baseline gap-3">
          {health.latency_ms != null && (
            <span className="font-mono text-2xl font-medium tabular-nums text-mdx-fg">
              {health.latency_ms}
              <span className="text-sm text-mdx-fg-muted">ms</span>
            </span>
          )}
          <span className={`text-xs font-medium ${style.text}`}>
            {style.label}
          </span>
        </div>
        <p className="mt-2 text-xs text-mdx-fg-subtle">
          Checked {formatTimeAgo(health.last_checked)}
        </p>
      </div>
    </ProductPanel>
  );
}

export function AdminServiceCards({
  services,
}: {
  services: ServiceHealth[];
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {services.map((svc) => (
        <ServiceCard key={svc.service_name} health={svc} />
      ))}
    </div>
  );
}
