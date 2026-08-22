"use client";

import { useSyncExternalStore } from "react";
import { Activity, Map as MapIcon, MessageCircle } from "lucide-react";
import DottedMap from "dotted-map";
import { Area, AreaChart, CartesianGrid } from "recharts";

import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";

type MapPoint = { x: number; y: number };

const SERVER_MAP_POINTS: MapPoint[] = [];

let cachedMapPoints: MapPoint[] | null = null;

function getMapPoints(): MapPoint[] {
  if (cachedMapPoints) {
    return cachedMapPoints;
  }

  const map = new DottedMap({ height: 55, grid: "diagonal" });
  cachedMapPoints = map.getPoints();
  return cachedMapPoints;
}

function useDottedMapPoints(): MapPoint[] {
  return useSyncExternalStore(
    () => () => {},
    getMapPoints,
    () => SERVER_MAP_POINTS
  );
}

const svgOptions = {
  backgroundColor: "var(--color-background)",
  color: "currentColor",
  radius: 0.15,
};

function DottedWorldMap() {
  const points = useDottedMapPoints();

  return (
    <svg viewBox="0 0 120 60" style={{ background: svgOptions.backgroundColor }}>
      {points.map((point, index) => (
        <circle
          key={index}
          cx={point.x}
          cy={point.y}
          r={svgOptions.radius}
          fill={svgOptions.color}
        />
      ))}
    </svg>
  );
}

const chartConfig = {
  stems: {
    label: "Stems",
    color: "#c4a574",
  },
  mixes: {
    label: "Mixes",
    color: "#8a7355",
  },
} satisfies ChartConfig;

const chartData = [
  { month: "May", stems: 56, mixes: 224 },
  { month: "June", stems: 56, mixes: 224 },
  { month: "January", stems: 126, mixes: 252 },
  { month: "February", stems: 205, mixes: 410 },
  { month: "March", stems: 200, mixes: 126 },
  { month: "April", stems: 400, mixes: 800 },
];

function MonitoringChart() {
  return (
    <ChartContainer className="aspect-auto h-96 md:h-[30rem]" config={chartConfig}>
      <AreaChart
        accessibilityLayer
        data={chartData}
        margin={{
          left: 0,
          right: 0,
        }}
      >
        <defs>
          <linearGradient id="fillStems" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-stems)" stopOpacity={0.8} />
            <stop
              offset="55%"
              stopColor="var(--color-stems)"
              stopOpacity={0.1}
            />
          </linearGradient>
          <linearGradient id="fillMixes" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-mixes)" stopOpacity={0.8} />
            <stop
              offset="55%"
              stopColor="var(--color-mixes)"
              stopOpacity={0.1}
            />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} />
        <ChartTooltip
          active
          cursor={false}
          content={<ChartTooltipContent className="bg-mdx-bg-elevated" />}
        />
        <Area
          strokeWidth={2}
          dataKey="mixes"
          type="stepBefore"
          fill="url(#fillMixes)"
          fillOpacity={0.1}
          stroke="var(--color-mixes)"
          stackId="a"
        />
        <Area
          strokeWidth={2}
          dataKey="stems"
          type="stepBefore"
          fill="url(#fillStems)"
          fillOpacity={0.1}
          stroke="var(--color-stems)"
          stackId="a"
        />
      </AreaChart>
    </ChartContainer>
  );
}

export function Features() {
  return (
    <section className="bg-mdx-bg px-4 pb-16 md:pb-24">
      <div className="mx-auto grid max-w-5xl border border-mdx-border md:grid-cols-2">
        <div>
          <div className="p-6 sm:p-12">
            <span className="flex items-center gap-2 text-mdx-fg-muted">
              <MapIcon className="size-4" />
              Always in sync
            </span>

            <p className="mt-8 text-2xl font-semibold tracking-tight text-mdx-fg">
              Your studio travels with you.
              <span className="mt-2 block font-normal text-mdx-fg-muted">
                Sessions, stems, and project state — live wherever you open Melodex.
              </span>
            </p>
          </div>

          <div aria-hidden className="relative">
            <div className="absolute inset-0 z-10 m-auto size-fit">
              <div className="relative z-[1] flex size-fit w-fit items-center gap-2 rounded-[var(--radius)] border border-mdx-border bg-mdx-bg-elevated px-3 py-1 text-xs font-medium text-mdx-fg shadow-md shadow-black/20">
                <span className="text-lg">🎧</span> Just dropped in from Berlin
              </div>
              <div className="absolute inset-2 -bottom-2 mx-auto rounded-[var(--radius)] border border-mdx-border bg-mdx-bg-subtle px-3 py-4 text-xs font-medium shadow-md shadow-black/20" />
            </div>

            <div className="relative overflow-hidden text-mdx-fg-muted">
              <div className="absolute inset-0 z-[1] bg-[radial-gradient(var(--tw-gradient-stops))] from-transparent to-mdx-bg to-75%" />
              <DottedWorldMap />
            </div>
          </div>
        </div>

        <div className="overflow-hidden border-t border-mdx-border bg-mdx-bg-subtle p-6 sm:p-12 md:border-0 md:border-l md:border-mdx-border">
          <div className="relative z-10">
            <span className="flex items-center gap-2 text-mdx-fg-muted">
              <MessageCircle className="size-4" />
              Real humans. Real fast.
            </span>

            <p className="my-8 text-2xl font-semibold tracking-tight text-mdx-fg">
              Stuck on a mix? We&apos;ve got you.
              <span className="mt-2 block font-normal text-mdx-fg-muted">
                Workflow, exports, account stuff — talk to people who actually ship music tools.
              </span>
            </p>
          </div>

          <div aria-hidden className="flex flex-col gap-8">
            <div>
              <div className="flex items-center gap-2">
                <span className="flex size-5 items-center justify-center rounded-full border border-mdx-border">
                  <span className="size-3 rounded-full bg-mdx-accent" />
                </span>
                <span className="text-xs text-mdx-fg-muted">Sat 22 Feb</span>
              </div>
              <div className="mt-1.5 w-3/5 rounded-[var(--radius)] border border-mdx-border bg-mdx-bg-elevated p-3 text-xs text-mdx-fg">
                Yo — how do I bounce stems without nuking my routing?
              </div>
            </div>

            <div>
              <div className="mb-1 ml-auto w-3/5 rounded-[var(--radius)] bg-mdx-accent p-3 text-xs text-mdx-bg">
                Project → Export → WAV stems. Channel routing stays locked. You&apos;re good.
              </div>
              <span className="block text-right text-xs text-mdx-fg-muted">
                Just now
              </span>
            </div>
          </div>
        </div>

        <div className="col-span-full border-y border-mdx-border p-12">
          <p className="text-center font-serif text-4xl font-semibold text-mdx-fg lg:text-7xl">
            Built to stay up.
          </p>
          <p className="mx-auto mt-4 max-w-md text-center text-sm text-mdx-fg-muted lg:text-base">
            99.99% uptime. Your session doesn&apos;t wait for maintenance windows.
          </p>
        </div>

        <div className="relative col-span-full">
          <div className="absolute z-10 max-w-lg px-6 pr-12 pt-6 md:px-12 md:pt-12">
            <span className="flex items-center gap-2 text-mdx-fg-muted">
              <Activity className="size-4" />
              Live pulse
            </span>

            <p className="my-8 text-2xl font-semibold tracking-tight text-mdx-fg">
              See what&apos;s moving in your studio.
              <span className="mt-2 block font-normal text-mdx-fg-muted">
                Stems, mixes, exports — the full pipeline, in real time. No guessing. No spreadsheet.
              </span>
            </p>
          </div>
          <MonitoringChart />
        </div>
      </div>
    </section>
  );
}
