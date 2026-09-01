"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";

import { ProductPanel } from "@/components/product";
import type { AdminUser } from "@/lib/admin/types";

const PLAN_BADGE_STYLES: Record<string, string> = {
  free: "border-mdx-border text-mdx-fg-muted",
  hobby: "border-mdx-accent/30 bg-mdx-accent/10 text-mdx-accent",
  creator: "border-green-500/30 bg-green-500/10 text-green-400",
  label: "border-purple-500/30 bg-purple-500/10 text-purple-400",
};

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function isInLast7Days(dateStr: string | null): boolean {
  if (!dateStr) return false;
  const d = new Date(dateStr).getTime();
  return Date.now() - d < 7 * 86400000;
}

function UserTableContent({
  users,
  total,
  page,
  pageSize,
  search,
  plan,
}: {
  users: AdminUser[];
  total: number;
  page: number;
  pageSize: number;
  search: string;
  plan: string;
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  function buildHref(p: number) {
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (plan && plan !== "all") params.set("plan", plan);
    params.set("page", String(p));
    return `/admin/users?${params.toString()}`;
  }

  if (!users.length) {
    return (
      <div className="flex h-40 items-center justify-center text-sm text-mdx-fg-muted">
        {search || (plan && plan !== "all")
          ? "No users match your filters"
          : "No users registered yet"}
      </div>
    );
  }

  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-mdx-border text-xs uppercase tracking-wide text-mdx-fg-subtle">
              <th className="px-4 py-3 font-medium">User</th>
              <th className="px-4 py-3 font-medium">Plan</th>
              <th className="hidden px-4 py-3 font-medium md:table-cell">
                Provider
              </th>
              <th className="hidden px-4 py-3 font-medium md:table-cell">
                Joined
              </th>
              <th className="hidden px-4 py-3 font-medium lg:table-cell">
                Last active
              </th>
              <th className="px-4 py-3 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <tr
                key={user.id}
                className="border-b border-mdx-border/50 transition-colors hover:bg-mdx-bg-subtle/30"
              >
                <td className="px-4 py-3">
                  <Link
                    href={`/admin/users/${user.id}`}
                    className="group flex items-center gap-3"
                  >
                    {user.avatar_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={user.avatar_url}
                        alt=""
                        className="size-8 rounded-full object-cover"
                      />
                    ) : (
                      <div className="flex size-8 items-center justify-center rounded-full bg-mdx-bg-subtle text-xs font-medium text-mdx-fg">
                        {(user.full_name ?? user.email ?? "?")
                          .slice(0, 2)
                          .toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="truncate font-medium text-mdx-fg group-hover:text-mdx-accent">
                        {user.full_name ?? "Unnamed"}
                      </p>
                      <p className="truncate text-xs text-mdx-fg-muted">
                        {user.email}
                      </p>
                    </div>
                  </Link>
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`inline-block rounded-full border px-2 py-0.5 text-xs font-medium capitalize ${PLAN_BADGE_STYLES[user.plan] ?? PLAN_BADGE_STYLES.free}`}
                  >
                    {user.plan}
                  </span>
                </td>
                <td className="hidden px-4 py-3 text-mdx-fg-muted md:table-cell">
                  {user.auth_provider}
                </td>
                <td className="hidden px-4 py-3 text-mdx-fg-muted md:table-cell">
                  {formatDate(user.created_at)}
                </td>
                <td className="hidden px-4 py-3 text-mdx-fg-muted lg:table-cell">
                  {user.last_sign_in_at
                    ? formatDate(user.last_sign_in_at)
                    : "—"}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${isInLast7Days(user.last_sign_in_at) ? "bg-green-500/10 text-green-400" : "bg-mdx-bg-subtle text-mdx-fg-subtle"}`}
                  >
                    {isInLast7Days(user.last_sign_in_at)
                      ? "Active"
                      : "Inactive"}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm">
          <p className="text-mdx-fg-muted">
            Page {page} of {totalPages} ({total} users)
          </p>
          <div className="flex gap-2">
            {page > 1 && (
              <Link
                href={buildHref(page - 1)}
                className="rounded-lg border border-mdx-border px-3 py-1.5 text-mdx-fg-muted transition-colors hover:border-mdx-border-strong hover:text-mdx-fg"
              >
                Previous
              </Link>
            )}
            {page < totalPages && (
              <Link
                href={buildHref(page + 1)}
                className="rounded-lg border border-mdx-border px-3 py-1.5 text-mdx-fg-muted transition-colors hover:border-mdx-border-strong hover:text-mdx-fg"
              >
                Next
              </Link>
            )}
          </div>
        </div>
      )}
    </>
  );
}

export function AdminUserTable({
  users,
  total,
  page,
  pageSize,
  search,
  plan,
}: {
  users: AdminUser[];
  total: number;
  page: number;
  pageSize: number;
  search: string;
  plan: string;
}) {
  return (
    <ProductPanel className="p-0 overflow-hidden">
      <Suspense
        fallback={
          <div className="flex h-40 items-center justify-center text-sm text-mdx-fg-muted">
            Loading users…
          </div>
        }
      >
        <UserTableContent
          users={users}
          total={total}
          page={page}
          pageSize={pageSize}
          search={search}
          plan={plan}
        />
      </Suspense>
    </ProductPanel>
  );
}
