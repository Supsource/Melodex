import { cn } from "@/lib/utils";
import type { GridSize } from "@/daw/math/timeline-math";

export const EDIT_GRIDS: GridSize[] = ["1/4", "1/8", "1/16"];

export function controlChipClass(active = false): string {
  return cn(
    "inline-flex h-7 min-w-7 items-center justify-center px-1.5 font-mono text-[10px] font-semibold leading-none tabular-nums",
    active ? "bg-[#4d9bff] text-[#08101b]" : "text-white/85 hover:bg-white/[0.08]"
  );
}
