import type { Metadata } from "next";

import { AdminServiceCards } from "@/components/admin/admin-system/admin-service-card";
import { AdminSystemInfo } from "@/components/admin/admin-system/admin-system-info";
import { ProductPageHeader } from "@/components/ui/page-chrome";
import { getServiceHealth } from "@/lib/admin/queries";

export const metadata: Metadata = {
  title: "System — Admin — Melodex Studio",
};

export const dynamic = "force-dynamic";

export default async function AdminSystemPage() {
  const services = await getServiceHealth();

  return (
    <>
      <ProductPageHeader
        eyebrow="Admin"
        title="System Health"
        description="Monitor microservice status, latency, and infrastructure health."
      />

      <div className="mb-8">
        <AdminServiceCards services={services} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <AdminSystemInfo />

        <div className="rounded-2xl border border-mdx-border/80 bg-mdx-bg-elevated/40 p-6 backdrop-blur-sm sm:p-8">
          <h2 className="mb-4 text-base font-medium text-mdx-fg">
            Useful links
          </h2>
          <ul className="space-y-3">
            <li>
              <a
                href="https://supabase.com/dashboard"
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm text-mdx-accent transition-colors hover:text-mdx-fg"
              >
                Supabase Dashboard →
              </a>
            </li>
            <li>
              <a
                href="https://dashboard.render.com"
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm text-mdx-accent transition-colors hover:text-mdx-fg"
              >
                Render.com Dashboard →
              </a>
            </li>
            <li>
              <a
                href="https://huggingface.co/Supsource/tansen"
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm text-mdx-accent transition-colors hover:text-mdx-fg"
              >
                Tansen Model (HuggingFace) →
              </a>
            </li>
            <li>
              <a
                href="https://vercel.com"
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm text-mdx-accent transition-colors hover:text-mdx-fg"
              >
                Vercel Dashboard →
              </a>
            </li>
          </ul>
        </div>
      </div>
    </>
  );
}
