import { Minus, Plus } from 'lucide-react';

import { Button } from '@/components/ui/button';

interface ZoomControllerProps {
  onZoomIn: () => void;
  onZoomOut: () => void;
  zoomLabel: string;
}

export function ZoomController({
  onZoomIn,
  onZoomOut,
  zoomLabel
}: ZoomControllerProps) {
  return (
    <div className="inline-flex h-6 items-center gap-1 rounded-[6px] border border-white/6 bg-black/14 px-1 py-0.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={onZoomOut}
        className="h-4 w-4 rounded-[3px] border border-white/6 bg-white/[0.02] p-0 text-muted-foreground"
        title="Zoom out"
      >
        <Minus className="size-2.5" />
      </Button>
      <div className="min-w-[2.5rem] text-center text-[9px] uppercase tracking-[0.18em] text-muted-foreground">
        {zoomLabel}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={onZoomIn}
        className="h-4 w-4 rounded-[3px] border border-white/6 bg-white/[0.02] p-0 text-muted-foreground"
        title="Zoom in"
      >
        <Plus className="size-2.5" />
      </Button>
    </div>
  );
}
