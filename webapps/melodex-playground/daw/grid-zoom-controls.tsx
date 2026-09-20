"use client";

import { controlChipClass, EDIT_GRIDS } from "@/daw/control-chips";
import { useProjectStore } from "@/store/project-store";

export function GridZoomControls() {
  const gridSize = useProjectStore((state) => state.gridSize);
  const zoomLevel = useProjectStore((state) => state.zoomLevel);
  const setGridSize = useProjectStore((state) => state.setGridSize);
  const setZoomLevel = useProjectStore((state) => state.setZoomLevel);

  return (
    <div className="flex h-7 items-center border border-white/[0.07] bg-black/20">
      {EDIT_GRIDS.map((size) => (
        <button
          key={size}
          type="button"
          aria-pressed={gridSize === size}
          className={controlChipClass(gridSize === size)}
          onClick={() => setGridSize(size)}
        >
          {size}
        </button>
      ))}
      <span className="mx-0.5 h-4 w-px bg-white/15" />
      <button type="button" aria-label="Zoom out" className={controlChipClass()} onClick={() => setZoomLevel(zoomLevel / 1.2)}>
        −
      </button>
      <span className="min-w-9 px-1 text-center font-mono text-[10px] font-semibold tabular-nums text-white/90">
        {Math.round(zoomLevel * 100)}%
      </span>
      <button type="button" aria-label="Zoom in" className={controlChipClass()} onClick={() => setZoomLevel(zoomLevel * 1.2)}>
        +
      </button>
    </div>
  );
}
