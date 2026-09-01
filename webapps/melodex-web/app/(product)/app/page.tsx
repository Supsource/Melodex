import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Clock3,
  FolderOpen,
  Plus,
  Sparkles,
  Upload,
  Wand2,
} from "lucide-react";

import {
  ProductPageHeader,
  ProductPanel,
  ProductStatCard,
} from "@/components/product";
import { Button } from "@/components/ui/button";
import { loadCurrentEntitlement } from "@/lib/billing/load-current";
import { PLAN_LABELS } from "@/lib/billing/plans";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Dashboard — Melodex Studio",
};

const quickActions = [
  { label: "Blank project", icon: Plus, description: "Start from scratch" },
  { label: "AI sketch", icon: Wand2, description: "Generate a first draft" },
  { label: "Import MIDI", icon: Upload, description: "Bring in existing work" },
];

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

  const entitlement = await loadCurrentEntitlement();
  const firstName = displayName.split(" ")[0];

  return (
    <>
      <ProductPageHeader
        eyebrow="Workspace"
        title={`Welcome back, ${firstName}`}
        description="Compose, arrange, and export — all from one place. Start a new session or pick up where you left off."
        action={
          <Button className="bg-mdx-accent text-mdx-bg hover:bg-mdx-fg">
            <Plus className="size-4" />
            New project
          </Button>
        }
      />

      <div className="mb-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <ProductStatCard label="Projects" value="0" hint="No active sessions" />
        <ProductStatCard
          label="AI generations"
          value="—"
          hint="Metering not enabled yet"
        />
        <ProductStatCard label="Storage" value="—" hint="Metering not enabled yet" />
        <ProductStatCard
          label="Plan"
          value={PLAN_LABELS[entitlement.planId]}
          hint={entitlement.entitled ? "Entitled" : "Not entitled"}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <ProductPanel className="lg:col-span-2">
          <div className="mb-6 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-medium text-mdx-fg">Your projects</h2>
              <p className="mt-1 text-sm text-mdx-fg-muted">
                Sessions you&apos;ve created or edited recently.
              </p>
            </div>
            <Link
              href="#"
              className="text-sm text-mdx-fg-muted transition-colors hover:text-mdx-fg"
            >
              View all
            </Link>
          </div>

          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-mdx-border-strong bg-mdx-bg/50 px-6 py-16 text-center">
            <div className="mb-4 flex size-12 items-center justify-center rounded-2xl border border-mdx-border bg-mdx-bg-subtle text-mdx-fg-muted">
              <FolderOpen className="size-5" />
            </div>
            <h3 className="text-base font-medium text-mdx-fg">
              No projects yet
            </h3>
            <p className="mt-2 max-w-sm text-sm text-mdx-fg-muted">
              Create your first composition to see it here. Melodex will keep
              your arrangements, stems, and exports organized.
            </p>
            <Button className="mt-6 bg-mdx-accent text-mdx-bg hover:bg-mdx-fg">
              <Plus className="size-4" />
              Create your first project
            </Button>
          </div>
        </ProductPanel>

        <div className="space-y-6">
          <ProductPanel>
            <h2 className="text-lg font-medium text-mdx-fg">Quick start</h2>
            <p className="mt-1 text-sm text-mdx-fg-muted">
              Jump into a workflow in one click.
            </p>
            <ul className="mt-5 space-y-2">
              {quickActions.map(({ label, icon: Icon, description }) => (
                <li key={label}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-3 rounded-xl border border-mdx-border/60 bg-mdx-bg/40 px-4 py-3 text-left transition-colors hover:border-mdx-border-strong hover:bg-mdx-bg-subtle/50"
                  >
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-mdx-accent/10 text-mdx-accent">
                      <Icon className="size-4" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-mdx-fg">{label}</p>
                      <p className="text-xs text-mdx-fg-muted">{description}</p>
                    </div>
                    <ArrowRight className="ml-auto size-4 text-mdx-fg-subtle" />
                  </button>
                </li>
              ))}
            </ul>
          </ProductPanel>

          <ProductPanel>
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-medium text-mdx-fg">
                  <Sparkles className="size-4 text-mdx-accent" />
                  Usage
                </h2>
                <p className="mt-1 text-sm text-mdx-fg-muted">
                  {PLAN_LABELS[entitlement.planId]} · {entitlement.entitled ? "entitled" : "not entitled"}.
                  Usage metering is not enabled yet.
                </p>
              </div>
              <Clock3 className="size-4 shrink-0 text-mdx-fg-subtle" />
            </div>
            <div className="mt-5 h-2 overflow-hidden rounded-full bg-mdx-bg-subtle">
              <div className="h-full w-0 rounded-full bg-mdx-accent" />
            </div>
            <Link
              href="/app/usages"
              className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-mdx-accent transition-colors hover:text-mdx-fg"
            >
              View full usage
              <ArrowRight className="size-3.5" />
            </Link>
          </ProductPanel>
        </div>
      </div>
    </>
  );
}
