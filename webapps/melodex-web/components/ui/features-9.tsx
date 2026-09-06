"use client";

import { useSyncExternalStore } from "react";
import { Map as MapIcon, MessageCircle } from "lucide-react";
import DottedMap from "dotted-map";

type MapPoint = { x: number; y: number };

const SERVER_MAP_POINTS: MapPoint[] = [];
let cachedMapPoints: MapPoint[] | null = null;

function getMapPoints(): MapPoint[] {
  if (cachedMapPoints) return cachedMapPoints;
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

function DottedWorldMap() {
  const points = useDottedMapPoints();

  return (
    <svg viewBox="0 0 120 60" className="text-[#5d6c7b]">
      {points.map((point, index) => (
        <circle key={index} cx={point.x} cy={point.y} r={0.15} fill="currentColor" />
      ))}
    </svg>
  );
}

export function Features() {
  return (
    <section className="bg-[#f1f4f7] px-4 py-16 md:px-8 md:py-20">
      <div className="mx-auto grid max-w-[1440px] gap-6 md:grid-cols-2">
        <div className="overflow-hidden rounded-[24px] bg-white">
          <div className="p-8 md:p-10">
            <span className="flex items-center gap-2 text-[14px] font-medium text-[#5d6c7b]">
              <MapIcon className="size-4" />
              Always in sync
            </span>
            <h3
              className="mt-5 font-medium tracking-tight text-[#1c2b33]"
              style={{ fontSize: "clamp(1.5rem, 2.5vw, 2.25rem)", lineHeight: 1.25 }}
            >
              Your studio follows you around.
            </h3>
            <p className="mt-3 text-[18px] leading-[1.44] text-[#5d6c7b]">
              Sessions, stems, and project state. Open Melodex anywhere and
              pick up where you left off.
            </p>
          </div>
          <div className="relative px-4 pb-8">
            <div className="absolute inset-x-0 top-6 z-10 mx-auto w-fit">
              <div className="rounded-full bg-white px-3 py-1.5 text-[13px] font-medium text-[#1c2b33] shadow-[0_2px_4px_rgba(0,0,0,0.1)]">
                Opened this morning in Berlin
              </div>
            </div>
            <div className="overflow-hidden rounded-[20px] bg-[#f7f8fa] pt-10">
              <DottedWorldMap />
            </div>
          </div>
        </div>

        <div className="overflow-hidden rounded-[24px] bg-white p-8 md:p-10">
          <span className="flex items-center gap-2 text-[14px] font-medium text-[#5d6c7b]">
            <MessageCircle className="size-4" />
            Support
          </span>
          <h3
            className="mt-5 font-medium tracking-tight text-[#1c2b33]"
            style={{ fontSize: "clamp(1.5rem, 2.5vw, 2.25rem)", lineHeight: 1.25 }}
          >
            Stuck at 2am? Ask a person.
          </h3>
          <p className="mt-3 text-[18px] leading-[1.44] text-[#5d6c7b]">
            Workflow, exports, account stuff. You talk to people who make
            music tools for a living.
          </p>

          <div className="mt-10 flex flex-col gap-6">
            <div>
              <span className="text-[12px] text-[#5d6c7b]">Sat 22 Feb</span>
              <div className="mt-1.5 w-3/5 rounded-[20px] bg-[#f1f4f7] p-3 text-[14px] text-[#1c2b33]">
                How do I bounce stems without messing up my routing?
              </div>
            </div>
            <div>
              <div className="ml-auto w-3/5 rounded-[20px] bg-[#b28735] p-3 text-[14px] text-white">
                Project, Export, then WAV stems. Your routing stays as it is.
              </div>
              <span className="mt-1 block text-right text-[12px] text-[#5d6c7b]">
                Just now
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
