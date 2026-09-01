"use client";

import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

import { ProductPanel } from "@/components/product";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";

const chartConfig = {
  signups: {
    label: "Sign-ups",
    color: "var(--mdx-accent)",
  },
} satisfies ChartConfig;

export function AdminSignupChart({
  data,
}: {
  data: { date: string; count: number }[];
}) {
  if (!data.length) {
    return (
      <ProductPanel>
        <h2 className="text-lg font-medium text-mdx-fg">Sign-up trend</h2>
        <p className="mt-1 text-sm text-mdx-fg-muted">Last 30 days</p>
        <div className="mt-8 flex h-48 items-center justify-center text-sm text-mdx-fg-muted">
          No sign-up data yet
        </div>
      </ProductPanel>
    );
  }

  return (
    <ProductPanel>
      <h2 className="text-lg font-medium text-mdx-fg">Sign-up trend</h2>
      <p className="mt-1 text-sm text-mdx-fg-muted">Last 30 days</p>
      <div className="mt-6">
        <ChartContainer config={chartConfig} className="h-48 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data}>
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="var(--mdx-border)"
              />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 11, fill: "var(--mdx-fg-muted)" }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: "var(--mdx-fg-muted)" }}
                axisLine={false}
                tickLine={false}
                allowDecimals={false}
              />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Line
                type="monotone"
                dataKey="count"
                stroke="var(--mdx-accent)"
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4, fill: "var(--mdx-accent)" }}
              />
            </LineChart>
          </ResponsiveContainer>
        </ChartContainer>
      </div>
    </ProductPanel>
  );
}
