import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Music2, Plus, Sparkles } from "lucide-react";

import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Dashboard — Melodex Studio",
};

export default async function DashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const displayName =
    user?.user_metadata?.full_name ??
    user?.user_metadata?.name ??
    user?.email?.split("@")[0] ??
    "Producer";

  return (
    <main className="flex-1 px-6 py-8 sm:px-8 lg:px-10">
      <header className="mb-10">
        <p className="text-sm text-mdx-fg-muted">Welcome back</p>
        <h1 className="mt-1 font-serif text-3xl tracking-tight text-mdx-fg sm:text-4xl">
          {displayName}
        </h1>
        <p className="mt-2 max-w-xl text-sm text-mdx-fg-muted">
          Your composition workspace. Create projects, track usage, and manage
          your plan from here.
        </p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <div className="rounded-xl border border-mdx-border bg-mdx-bg-elevated p-6">
          <div className="mb-4 flex size-10 items-center justify-center rounded-lg bg-mdx-accent/15 text-mdx-accent">
            <Plus className="size-5" />
          </div>
          <h2 className="text-lg font-medium text-mdx-fg">New project</h2>
          <p className="mt-2 text-sm text-mdx-fg-muted">
            Start a fresh composition with AI-assisted arrangement tools.
          </p>
          <button
            type="button"
            className="mt-5 inline-flex items-center gap-2 text-sm font-medium text-mdx-accent transition-colors hover:text-mdx-fg"
          >
            Create project
            <ArrowRight className="size-4" />
          </button>
        </div>

        <div className="rounded-xl border border-mdx-border bg-mdx-bg-elevated p-6">
          <div className="mb-4 flex size-10 items-center justify-center rounded-lg bg-mdx-accent/15 text-mdx-accent">
            <Music2 className="size-5" />
          </div>
          <h2 className="text-lg font-medium text-mdx-fg">Recent projects</h2>
          <p className="mt-2 text-sm text-mdx-fg-muted">
            No projects yet. Your latest work will show up here.
          </p>
        </div>

        <div className="rounded-xl border border-mdx-border bg-mdx-bg-elevated p-6 sm:col-span-2 xl:col-span-1">
          <div className="mb-4 flex size-10 items-center justify-center rounded-lg bg-mdx-accent/15 text-mdx-accent">
            <Sparkles className="size-5" />
          </div>
          <h2 className="text-lg font-medium text-mdx-fg">AI generations</h2>
          <p className="mt-2 text-sm text-mdx-fg-muted">
            0 of 50 monthly generations used on your current plan.
          </p>
          <Link
            href="/app/usages"
            className="mt-5 inline-flex items-center gap-2 text-sm font-medium text-mdx-accent transition-colors hover:text-mdx-fg"
          >
            View usage
            <ArrowRight className="size-4" />
          </Link>
        </div>
      </div>
    </main>
  );
}
