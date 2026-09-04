import type { Metadata } from "next";

import { AdminSignupChart } from "@/components/admin/admin-overview/admin-signup-chart";
import { AdminPlanChart } from "@/components/admin/admin-overview/admin-plan-chart";
import { AdminActivityFeed } from "@/components/admin/admin-overview/admin-activity-feed";
import { AdminServiceHealth } from "@/components/admin/admin-overview/admin-service-health";
import { ProductPageHeader, ProductStatCard } from "@/components/ui/page-chrome";
import { getActivityLog, getServiceHealth } from "@/lib/admin/queries";
import { PLAN_PRICES } from "@/lib/admin/types";

export const metadata: Metadata = {
  title: "Overview — Admin — Melodex Studio",
};

export const dynamic = "force-dynamic";

function computeMRR(distribution: Record<string, number>): number {
  return Object.entries(distribution).reduce((sum, [plan, count]) => {
    return sum + (PLAN_PRICES[plan] ?? 0) * count;
  }, 0);
}

export default async function AdminOverviewPage() {
  const [activityResult, serviceHealth] = await Promise.all([
    getActivityLog({ page: 1, pageSize: 15 }),
    getServiceHealth(),
  ]);

  const totalUsers = 0;
  const activeUsers7d = 0;
  const newUsersWeek = 0;
  const planDistribution: Record<string, number> = {};
  const signupsByDay: { date: string; count: number }[] = [];
  const mrr = computeMRR(planDistribution);

  return (
    <>
      <ProductPageHeader
        eyebrow="Admin"
        title="Monitor"
        description="Platform overview — users, activity, and system health at a glance."
      />

      <div className="mb-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <ProductStatCard
          label="Total users"
          value={totalUsers.toLocaleString()}
          hint="Since launch"
        />
        <ProductStatCard
          label="Active (7d)"
          value={activeUsers7d.toLocaleString()}
          hint="Last 7 days"
        />
        <ProductStatCard
          label="New this week"
          value={newUsersWeek.toLocaleString()}
          hint="Sign-ups"
        />
        <ProductStatCard
          label="MRR"
          value={`$${mrr.toLocaleString()}`}
          hint="Monthly recurring"
        />
      </div>

      <div className="mb-8 grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <AdminSignupChart data={signupsByDay} />
        </div>
        <div>
          <AdminPlanChart distribution={planDistribution} />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <AdminActivityFeed events={activityResult.events} />
        <AdminServiceHealth services={serviceHealth} />
      </div>
    </>
  );
}
