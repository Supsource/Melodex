import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { LoginForm } from "@/components/auth/login-form";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Login — Melodex Studio",
  description: "Sign in or create your Melodex Studio account.",
};

export default async function LoginPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    redirect("/app");
  }

  return (
    <main className="flex min-h-svh flex-1 items-center justify-center px-4 py-24 sm:px-6">
      <Suspense>
        <LoginForm />
      </Suspense>
    </main>
  );
}
