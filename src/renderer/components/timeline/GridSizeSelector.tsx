import { ChevronDown, Grid3X3 } from 'lucide-react';

import { useTimelineStore, GRID_SIZE_OPTIONS, type GridSize } from '@/hooks/useTimelineStore';
import { Button } from '@/components/ui/button';

export function GridSizeSelector() {
  const gridSize = useTimelineStore((s) => s.gridSize);
  const setGridSize = useTimelineStore((s) => s.setGridSize);

  const currentOption = GRID_SIZE_OPTIONS.find((opt) => opt.value === gridSize);
  const currentLabel = currentOption ? currentOption.label : '1 Bar';

  const handleCycle = () => {
    const currentIndex = GRID_SIZE_OPTIONS.findIndex((opt) => opt.value === gridSize);
    const nextIndex = (currentIndex + 1) % GRID_SIZE_OPTIONS.length;
    const nextOption = GRID_SIZE_OPTIONS[nextIndex];
    if (nextOption) {
      setGridSize(nextOption.value);
    }
  };

  return (
    <Button
      variant="secondary"
      size="sm"
      onClick={handleCycle}
      className="h-5 gap-1 rounded-[4px] border border-white/6 bg-black/12 px-2 text-[9px] uppercase tracking-[0.12em] text-foreground/70 hover:bg-white/[0.06]"
      title="Click to cycle grid snap size"
    >
      <Grid3X3 className="size-2.5" />
      <span>{currentLabel}</span>
      <ChevronDown className="size-2" />
    </Button>
  );
}
