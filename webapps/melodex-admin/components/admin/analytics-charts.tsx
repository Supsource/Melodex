"use client";

import { useId, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const colors = ["#2d9c48", "#303030", "#a3a3a3"];
const tooltipStyle = {
  background: "#fff",
  border: "1px solid #e5eaf1",
  borderRadius: 12,
  fontSize: 12,
  boxShadow: "0 8px 24px #172b4314",
};
type Series = { key: string; label: string };
type Point = { date: string; [key: string]: number | string | null };

export function TrendChart({
  data,
  series,
  currency = false,
}: {
  data: Point[];
  series: Series[];
  currency?: boolean;
}) {
  const [days, setDays] = useState(30);
  const id = useId().replaceAll(":", "");
  const visible = data.slice(-days);
  const hasValues = visible.some((point) =>
    series.some(
      (item) =>
        typeof point[item.key] === "number" && Number(point[item.key]) > 0,
    ),
  );
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-mdx-fg-muted">
          Daily totals · UTC{currency ? " · USD" : ""}
        </p>
        <div
          role="group"
          aria-label="Chart date range"
          className="flex rounded-lg bg-neutral-100 p-1"
        >
          {[7, 14, 30].map((range) => (
            <button
              type="button"
              key={range}
              aria-pressed={days === range}
              onClick={() => setDays(range)}
              className={`rounded-md px-3 py-1 text-xs font-medium ${days === range ? "bg-white text-neutral-800 shadow-sm" : "text-mdx-fg-muted hover:text-mdx-fg"}`}
            >
              {range} days
            </button>
          ))}
        </div>
      </div>
      {!hasValues && (
        <p className="mb-3 rounded-lg bg-neutral-50 px-3 py-2 text-xs text-mdx-fg-muted">
          {visible.some((point) =>
            series.some((item) => point[item.key] === null),
          )
            ? "Some amounts are unavailable. Missing values are left as gaps."
            : "No activity recorded in this period yet."}
        </p>
      )}
      <div
        className="analytics-trend h-64 w-full min-w-0"
        role="img"
        aria-label={`${series.map((item) => item.label).join(" and ")} over the last ${days} days. Exact values are available in the data table below.`}
      >
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <AreaChart
            data={visible}
            margin={{ top: 10, right: 8, left: -15, bottom: 0 }}
            accessibilityLayer
          >
            <defs>
              {series.map((item, index) => (
                <linearGradient
                  key={item.key}
                  id={`${id}-${item.key}`}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop
                    offset="0%"
                    stopColor={colors[index % colors.length]}
                    stopOpacity={0.18}
                  />
                  <stop
                    offset="100%"
                    stopColor={colors[index % colors.length]}
                    stopOpacity={0.01}
                  />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid
              stroke="#eeeeee"
              strokeDasharray="6 8"
              vertical={false}
            />
            <XAxis
              dataKey="date"
              tickFormatter={(date: string) => date.slice(5).replace("-", "/")}
              tick={{ fontSize: 11, fill: "#737373" }}
              axisLine={false}
              tickLine={false}
              minTickGap={28}
              dy={8}
            />
            <YAxis
              tick={{ fontSize: 11, fill: "#737373" }}
              axisLine={false}
              tickLine={false}
              allowDecimals={currency}
              tickFormatter={(value: number) =>
                currency ? `$${value}` : String(value)
              }
            />
            <Tooltip
              contentStyle={tooltipStyle}
              formatter={(value) =>
                currency
                  ? `$${Number(value).toFixed(2)}`
                  : Number(value).toLocaleString()
              }
            />
            <Legend
              iconType="circle"
              iconSize={7}
              wrapperStyle={{ fontSize: 12, paddingTop: 20 }}
            />
            {series.map((item, index) => (
              <Area
                key={item.key}
                type="monotone"
                dataKey={item.key}
                name={item.label}
                stroke={colors[index % colors.length]}
                strokeWidth={1.8}
                fill={`url(#${id}-${item.key})`}
                connectNulls={false}
                isAnimationActive={false}
              />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-4 border-t border-mdx-border pt-3 text-xs text-mdx-fg-muted">
        <summary className="w-fit rounded-md px-1 py-1 font-medium hover:text-neutral-800">
          View chart data
        </summary>
        <div className="mt-2 max-h-60 overflow-auto">
          <table className="w-full text-left">
            <caption className="sr-only">Daily chart values</caption>
            <thead>
              <tr>
                <th className="p-2">Date (UTC)</th>
                {series.map((item) => (
                  <th key={item.key} className="p-2">
                    {item.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={row.date} className="border-t border-mdx-border">
                  <td className="p-2">{row.date}</td>
                  {series.map((item) => (
                    <td key={item.key} className="p-2 tabular-nums">
                      {row[item.key] == null
                        ? "Unavailable"
                        : currency
                          ? `$${Number(row[item.key]).toFixed(2)}`
                          : row[item.key]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

export function BreakdownChart({
  rows,
  label = "Users",
}: {
  rows: { label: string; value: number }[];
  label?: string;
}) {
  if (!rows.some((row) => row.value > 0))
    return (
      <p className="flex min-h-48 items-center justify-center rounded-xl bg-neutral-50 text-sm text-mdx-fg-muted">
        No data recorded yet.
      </p>
    );
  return (
    <div
      className="min-w-0"
      style={{ height: Math.max(256, rows.length * 40) }}
      role="img"
      aria-label={`${label}: ${rows.map((row) => `${row.label}: ${row.value}`).join(", ")}`}
    >
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart
          data={rows}
          layout="vertical"
          margin={{ left: 0, right: 24 }}
          accessibilityLayer
        >
          <CartesianGrid
            horizontal={false}
            stroke="#eeeeee"
            strokeDasharray="6 8"
          />
          <XAxis
            type="number"
            allowDecimals={false}
            axisLine={false}
            tickLine={false}
            tick={{ fontSize: 11, fill: "#737373" }}
          />
          <YAxis
            type="category"
            dataKey="label"
            width={145}
            axisLine={false}
            tickLine={false}
            tick={{ fontSize: 11, fill: "#737373" }}
          />
          <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "#f1f5f9" }} />
          <Bar
            dataKey="value"
            name={label}
            fill="#2d9c48"
            radius={[0, 5, 5, 0]}
            barSize={22}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
