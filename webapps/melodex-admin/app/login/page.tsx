import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { LoginForm } from "@/components/auth/login-form";
import { isAdminUser } from "@/lib/auth/is-admin";
import { postLoginPath } from "@/lib/auth/paths";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Login — Admin — Melodex Studio",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const params = await searchParams;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "string") {
      query.set(key, value);
    }
  }

  if (user && isAdminUser(user)) {
    redirect(postLoginPath(query));
  }

  const host = (await headers()).get("host") ?? "";
  const showLocalDevHint =
    host.startsWith("localhost:") ||
    host.startsWith("127.0.0.1:") ||
    host === "localhost" ||
    host === "127.0.0.1";

  return (
    <main className="flex min-h-svh flex-1 items-center justify-center px-4 py-24 sm:px-6">
      <Suspense>
        <LoginForm
          showLocalDevHint={showLocalDevHint}
          forbidden={query.get("error") === "forbidden"}
        />
      </Suspense>
    </main>
  );
}
