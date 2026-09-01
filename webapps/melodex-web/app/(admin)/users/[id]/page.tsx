import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  CreditCard,
  KeyRound,
  Mail,
  ShieldCheck,
  User,
} from "lucide-react";

import { ProductPanel } from "@/components/product";
import { getUserById, getActivityLog } from "@/lib/admin/queries";

export const metadata: Metadata = {
  title: "User — Admin — Melodex Studio",
};

export const dynamic = "force-dynamic";

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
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
  return formatDate(dateStr);
}

export default async function AdminUserDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [user, activityResult] = await Promise.all([
    getUserById(id),
    getActivityLog({ userId: id, pageSize: 20 }),
  ]);

  if (!user) {
    notFound();
  }

  const initials = (user.full_name ?? user.email ?? "U")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <>
      {/* Back link */}
      <Link
        href="/admin/users"
        className="mb-6 inline-flex items-center gap-1.5 text-sm text-mdx-fg-muted transition-colors hover:text-mdx-fg"
      >
        <ArrowLeft className="size-3.5" />
        Back to users
      </Link>

      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center">
        {/* Avatar */}
        {user.avatar_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={user.avatar_url}
            alt=""
            className="size-16 rounded-full object-cover"
          />
        ) : (
          <div className="flex size-16 items-center justify-center rounded-full bg-mdx-bg-subtle text-xl font-medium text-mdx-fg">
            {initials}
          </div>
        )}

        <div>
          <h1 className="font-serif text-2xl tracking-tight text-mdx-fg sm:text-3xl">
            {user.full_name ?? "Unnamed User"}
          </h1>
          <p className="mt-1 text-sm text-mdx-fg-muted">{user.email}</p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Profile card */}
        <ProductPanel className="lg:col-span-1">
          <h2 className="mb-4 text-base font-medium text-mdx-fg">Profile</h2>
          <dl className="space-y-4">
            <div className="flex items-start gap-3">
              <User className="mt-0.5 size-4 shrink-0 text-mdx-fg-subtle" />
              <div>
                <dt className="text-xs text-mdx-fg-subtle">User ID</dt>
                <dd className="mt-0.5 font-mono text-xs text-mdx-fg-muted">
                  {user.id}
                </dd>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <CreditCard className="mt-0.5 size-4 shrink-0 text-mdx-fg-subtle" />
              <div>
                <dt className="text-xs text-mdx-fg-subtle">Plan</dt>
                <dd className="mt-0.5 capitalize text-mdx-fg">{user.plan}</dd>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <KeyRound className="mt-0.5 size-4 shrink-0 text-mdx-fg-subtle" />
              <div>
                <dt className="text-xs text-mdx-fg-subtle">Auth Provider</dt>
                <dd className="mt-0.5 text-mdx-fg">{user.auth_provider}</dd>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Calendar className="mt-0.5 size-4 shrink-0 text-mdx-fg-subtle" />
              <div>
                <dt className="text-xs text-mdx-fg-subtle">Joined</dt>
                <dd className="mt-0.5 text-mdx-fg">
                  {formatDate(user.created_at)}
                </dd>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Mail className="mt-0.5 size-4 shrink-0 text-mdx-fg-subtle" />
              <div>
                <dt className="text-xs text-mdx-fg-subtle">Last Active</dt>
                <dd className="mt-0.5 text-mdx-fg">
                  {user.last_sign_in_at
                    ? formatDate(user.last_sign_in_at)
                    : "Never"}
                </dd>
              </div>
            </div>
          </dl>
        </ProductPanel>

        {/* Activity timeline */}
        <ProductPanel className="lg:col-span-2">
          <h2 className="mb-4 text-base font-medium text-mdx-fg">
            Recent activity
          </h2>

          {!activityResult.events.length ? (
            <div className="flex h-32 items-center justify-center text-sm text-mdx-fg-muted">
              No activity recorded
            </div>
          ) : (
            <div className="space-y-1">
              {activityResult.events.map((event) => (
                <div
                  key={event.id}
                  className="flex items-center gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-mdx-bg-subtle/50"
                >
                  <ShieldCheck className="size-4 shrink-0 text-mdx-fg-subtle" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-mdx-fg">
                      {event.event_type.replace(/_/g, " ")}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs text-mdx-fg-subtle">
                    {timeAgo(event.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </ProductPanel>
      </div>
    </>
  );
}
