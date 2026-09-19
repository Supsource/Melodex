import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { LoginForm } from "@/components/login-form";
import { hostUsesSharedAuthCookies, marketingLoginRedirect } from "@/lib/auth/public-paths";

export const metadata: Metadata = {
  title: "Sign in",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const host = (await headers()).get("host") ?? "";
  if (hostUsesSharedAuthCookies(host)) {
    const params = await searchParams;
    const next = typeof params.next === "string" && params.next.startsWith("/") ? params.next : "/";
    const proto = (await headers()).get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
    const requestUrl = new URL(`${proto}://${host}/login`);
    redirect(marketingLoginRedirect(requestUrl, next).href);
  }

  return (
    <main className="flex min-h-svh items-center justify-center px-4 py-16">
      <Suspense>
        <LoginForm />
      </Suspense>
    </main>
  );
}
