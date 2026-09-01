import type { Metadata } from "next";

import { ProductPageHeader } from "@/components/product";
import { AdminActivityList } from "@/components/admin/admin-activity/admin-activity-list";
import { getActivityLog } from "@/lib/admin/queries";

export const metadata: Metadata = {
  title: "Activity — Admin — Melodex Studio",
};

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;

const EVENT_FILTERS = [
  { label: "All", value: "all" },
  { label: "Sign-ups", value: "signup" },
  { label: "Logins", value: "login" },
  { label: "Projects", value: "project_created" },
  { label: "AI Usage", value: "ai_generation" },
  { label: "Exports", value: "export" },
  { label: "Billing", value: "plan_upgrade" },
];

export default async function AdminActivityPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const page = Math.max(1, Number(params.page) || 1);
  const eventType = typeof params.type === "string" ? params.type : "all";

  const { events, total } = await getActivityLog({
    page,
    pageSize: PAGE_SIZE,
    eventType,
  });

  return (
    <>
      <ProductPageHeader
        eyebrow="Admin"
        title="Activity"
        description="Platform-wide event log — sign-ups, usage, exports, and billing events."
      />

      {/* Event type filters */}
      <div className="mb-6 flex gap-1 overflow-x-auto">
        {EVENT_FILTERS.map((f) => {
          const active = f.value === eventType;
          const params = new URLSearchParams();
          params.set("page", "1");
          if (f.value !== "all") params.set("type", f.value);
          const href = `/admin/activity?${params.toString()}`;

          return (
            <a
              key={f.value}
              href={href}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? "bg-mdx-bg-subtle text-mdx-fg"
                  : "text-mdx-fg-muted hover:bg-mdx-bg-subtle/50"
              }`}
            >
              {f.label}
            </a>
          );
        })}
      </div>

      <AdminActivityList
        events={events}
        total={total}
        page={page}
        pageSize={PAGE_SIZE}
        eventType={eventType}
      />
    </>
  );
}
