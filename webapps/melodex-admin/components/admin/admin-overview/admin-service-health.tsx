import { ProductPanel } from "@/components/ui/page-chrome";
import type { ServiceHealth } from "@/lib/admin/types";
import { SERVICES } from "@/lib/admin/types";

const STATUS_STYLES: Record<string, string> = {
  healthy: "bg-green-400",
  degraded: "bg-yellow-400",
  down: "bg-red-400",
  unknown: "bg-mdx-fg-subtle",
};

const STATUS_LABELS: Record<string, string> = {
  healthy: "Healthy",
  degraded: "Degraded",
  down: "Down",
  unknown: "Unknown",
};

function formatTimeAgo(dateStr: string): string {
  const now = Date.now();
  const then = new Date(dateStr).getTime();
  const diffMs = now - then;
  const diffMin = Math.floor(diffMs / 60000);

  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  return `${diffHr}h ago`;
}

export function AdminServiceHealth({
  services,
}: {
  services: ServiceHealth[];
}) {
  const serviceMap = new Map(services.map((s) => [s.service_name, s]));

  return (
    <ProductPanel>
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-medium text-mdx-fg">Service health</h2>
          <p className="mt-1 text-sm text-mdx-fg-muted">
            Microservice &amp; infrastructure status
          </p>
        </div>
      </div>

      <div className="space-y-2">
        {SERVICES.map((svc) => {
          const health = serviceMap.get(svc.key);
          const status = health?.status ?? "unknown";
          const dotColor = STATUS_STYLES[status] ?? STATUS_STYLES.unknown;

          return (
            <div
              key={svc.key}
              className="flex items-center justify-between rounded-lg px-3 py-2.5 transition-colors hover:bg-mdx-bg-subtle/50"
            >
              <div className="flex items-center gap-3">
                <div className={`size-2 rounded-full ${dotColor}`} />
                <span className="text-sm text-mdx-fg">{svc.name}</span>
              </div>
              <div className="flex items-center gap-3">
                {health?.latency_ms != null && (
                  <span className="font-mono text-xs text-mdx-fg-subtle">
                    {health.latency_ms}ms
                  </span>
                )}
                <span className="text-xs text-mdx-fg-subtle">
                  {STATUS_LABELS[status]}
                </span>
                {health?.last_checked && (
                  <span className="text-xs text-mdx-fg-subtle">
                    {formatTimeAgo(health.last_checked)}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <a
        href="/system"
        className="mt-4 inline-block text-sm text-mdx-fg-muted transition-colors hover:text-mdx-fg"
      >
        View full system health →
      </a>
    </ProductPanel>
  );
}
