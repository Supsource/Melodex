import type { Metadata } from "next";

import { ProductPageHeader } from "@/components/product";
import { AdminUserTable } from "@/components/admin/admin-users/admin-user-table";
import { getUsers } from "@/lib/admin/queries";

export const metadata: Metadata = {
  title: "Users — Admin — Melodex Studio",
};

export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;

const PLAN_FILTERS = [
  { label: "All", value: "all" },
  { label: "Free", value: "free" },
  { label: "Hobby", value: "hobby" },
  { label: "Creator", value: "creator" },
  { label: "Label", value: "label" },
];

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const page = Math.max(1, Number(params.page) || 1);
  const search = typeof params.search === "string" ? params.search : "";
  const plan = typeof params.plan === "string" ? params.plan : "all";

  const { users, total } = await getUsers({ page, pageSize: PAGE_SIZE, search, plan });

  return (
    <>
      <ProductPageHeader
        eyebrow="Admin"
        title="Users"
        description={`Manage and inspect all registered users. ${total} total.`}
      />

      {/* Plan filter tabs */}
      <div className="mb-6 flex gap-1 overflow-x-auto">
        {PLAN_FILTERS.map((f) => {
          const active = f.value === plan;
          const params = new URLSearchParams();
          if (search) params.set("search", search);
          if (f.value !== "all") params.set("plan", f.value);
          params.set("page", "1");
          const href = `/admin/users?${params.toString()}`;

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

      <AdminUserTable
        users={users}
        total={total}
        page={page}
        pageSize={PAGE_SIZE}
        search={search}
        plan={plan}
      />
    </>
  );
}
