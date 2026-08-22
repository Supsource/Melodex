import type { Metadata } from "next";

import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Account — Melodex Studio",
};

export default async function AccountPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const fullName =
    user?.user_metadata?.full_name ?? user?.user_metadata?.name ?? "—";
  const avatar = user?.user_metadata?.avatar_url ?? user?.user_metadata?.picture;

  return (
    <main className="flex-1 px-6 py-8 sm:px-8 lg:px-10">
      <header className="mb-8">
        <h1 className="font-serif text-3xl tracking-tight text-mdx-fg">
          Account
        </h1>
        <p className="mt-2 text-sm text-mdx-fg-muted">
          Manage your profile and sign-in details.
        </p>
      </header>

      <div className="max-w-2xl rounded-xl border border-mdx-border bg-mdx-bg-elevated p-6">
        <div className="flex items-center gap-4 border-b border-mdx-border pb-6">
          {avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={avatar}
              alt=""
              className="size-14 rounded-full border border-mdx-border object-cover"
            />
          ) : (
            <div className="flex size-14 items-center justify-center rounded-full border border-mdx-border bg-mdx-bg-subtle text-lg font-medium text-mdx-fg">
              {(user?.email?.[0] ?? "U").toUpperCase()}
            </div>
          )}
          <div>
            <p className="text-lg font-medium text-mdx-fg">{fullName}</p>
            <p className="text-sm text-mdx-fg-muted">{user?.email}</p>
          </div>
        </div>

        <dl className="mt-6 space-y-4 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-mdx-fg-muted">Email</dt>
            <dd className="text-mdx-fg">{user?.email}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-mdx-fg-muted">User ID</dt>
            <dd className="truncate font-mono text-xs text-mdx-fg-subtle">
              {user?.id}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-mdx-fg-muted">Provider</dt>
            <dd className="capitalize text-mdx-fg">
              {user?.app_metadata?.provider ?? "email"}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-mdx-fg-muted">Member since</dt>
            <dd className="text-mdx-fg">
              {user?.created_at
                ? new Date(user.created_at).toLocaleDateString()
                : "—"}
            </dd>
          </div>
        </dl>
      </div>
    </main>
  );
}
