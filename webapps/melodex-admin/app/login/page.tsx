import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { isSafeInternalPath, postLoginPath } from "@/lib/auth/paths";
import {
  ADMIN_COOKIE,
  adminConfig,
  verifySessionValue,
} from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Login — Admin — Melodex Studio",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "string") query.set(key, value);
  }
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (await verifySessionValue(token)) {
    redirect(postLoginPath(query));
  }

  const next =
    typeof params.next === "string" && isSafeInternalPath(params.next)
      ? params.next
      : "/dashboard";
  const error = typeof params.error === "string" ? params.error : "";
  const configured = Boolean(adminConfig());

  return (
    <main className="flex min-h-svh items-center justify-center bg-mdx-bg px-4 text-mdx-fg">
      <form
        action="/api/admin/login"
        method="post"
        className="w-full max-w-sm rounded-md border border-mdx-border bg-mdx-bg-elevated p-5"
      >
        <h1 className="font-serif text-2xl tracking-tight">Melodex admin</h1>
        <p className="mt-1 text-sm text-mdx-fg-muted">
          Internal dashboard. Credentials come from the server environment.
        </p>
        {error === "invalid" ? (
          <p className="mt-3 text-sm text-red-700">
            Email or password is incorrect.
          </p>
        ) : null}
        {error === "unconfigured" || !configured ? (
          <p className="mt-3 text-sm text-amber-800">
            Set ADMIN_EMAIL, ADMIN_PASSWORD, and ADMIN_SESSION_SECRET on the
            server.
          </p>
        ) : null}
        <label className="mt-4 block text-xs uppercase tracking-[0.14em] text-mdx-fg-subtle">
          Email
          <input
            name="email"
            type="email"
            autoComplete="username"
            required
            className="mt-1 w-full rounded-md border border-mdx-border bg-mdx-bg px-3 py-2 text-sm text-mdx-fg outline-none focus:border-mdx-accent"
          />
        </label>
        <label className="mt-3 block text-xs uppercase tracking-[0.14em] text-mdx-fg-subtle">
          Password
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
            className="mt-1 w-full rounded-md border border-mdx-border bg-mdx-bg px-3 py-2 text-sm text-mdx-fg outline-none focus:border-mdx-accent"
          />
        </label>
        <input type="hidden" name="next" value={next} />
        <button
          type="submit"
          className="mt-4 w-full rounded-md bg-mdx-fg px-3 py-2 text-sm font-medium text-mdx-bg"
        >
          Sign in
        </button>
      </form>
    </main>
  );
}
