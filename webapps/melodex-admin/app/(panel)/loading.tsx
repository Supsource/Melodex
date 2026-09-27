import { LoaderCircle } from "lucide-react";
import { RouteProgress } from "@/components/admin/route-progress";

export default function Loading() {
  return (
    <div role="status" aria-label="Loading page" className="space-y-6">
      <RouteProgress />
      <div className="flex items-center gap-2 text-sm text-mdx-fg-muted">
        <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
        <span>Loading your workspace…</span>
      </div>
      <div aria-hidden="true" className="space-y-5">
        <div className="space-y-3">
          <div className="admin-skeleton h-8 w-48 rounded-lg" />
          <div className="admin-skeleton h-3 w-72 max-w-full rounded" />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {[0, 1, 2].map((index) => (
            <div
              key={index}
              className="space-y-4 rounded-2xl border border-mdx-border bg-white p-5"
            >
              <div className="admin-skeleton h-3 w-24 rounded" />
              <div className="admin-skeleton h-9 w-28 rounded-lg" />
              <div className="admin-skeleton h-8 rounded-md" />
            </div>
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
          {[0, 1].map((index) => (
            <div
              key={index}
              className="rounded-2xl border border-mdx-border bg-white p-5"
            >
              <div className="admin-skeleton mb-6 h-4 w-36 rounded" />
              <div className="admin-skeleton h-56 rounded-xl" />
            </div>
          ))}
        </div>
        <div className="space-y-5 rounded-2xl border border-mdx-border bg-white p-5">
          {[0, 1, 2].map((index) => (
            <div key={index} className="admin-skeleton h-4 rounded" />
          ))}
        </div>
      </div>
    </div>
  );
}
