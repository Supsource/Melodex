import type { MouseEvent } from 'react';

import type { MidiClip } from '@common/types';

import { barLengthToWidth, barToX } from './timelineMath';

interface TimelineClipBlockProps {
  clip: MidiClip;
  colorIndex: number;
  isMoving: boolean;
  isSelected: boolean;
  onContextMenu: (event: MouseEvent<HTMLDivElement>) => void;
  onSelect: () => void;
  onMoveStart: (event: MouseEvent<HTMLDivElement>) => void;
  onResizeStart: (edge: 'start' | 'end', event: MouseEvent<HTMLButtonElement>) => void;
  zoomLevel: number;
}

function laneAccent(index: number): string {
  const green = 124 + (index % 4) * 18;
  return `linear-gradient(180deg, rgba(${green},${Math.min(green + 24, 220)},86,0.95), rgba(${green - 18},${Math.min(green + 6, 200)},68,0.95))`;
}

function sectionAccent(section: MidiClip['section'], colorIndex: number): string {
  switch (section) {
    case 'intro':
      return 'linear-gradient(180deg, rgba(119, 155, 216, 0.92), rgba(83, 112, 164, 0.94))';
    case 'chorus':
      return 'linear-gradient(180deg, rgba(137, 180, 96, 0.96), rgba(99, 138, 70, 0.95))';
    case 'bridge':
      return 'linear-gradient(180deg, rgba(187, 149, 96, 0.94), rgba(144, 107, 61, 0.95))';
    case 'outro':
      return 'linear-gradient(180deg, rgba(143, 128, 164, 0.9), rgba(104, 88, 124, 0.94))';
    default:
      return laneAccent(colorIndex);
  }
}

export function TimelineClipBlock({
  clip,
  colorIndex,
  isMoving,
  isSelected,
  onContextMenu,
  onSelect,
  onMoveStart,
  onResizeStart,
  zoomLevel
}: TimelineClipBlockProps) {
  const clipLeft = barToX(clip.startBar, zoomLevel);
  const clipWidth = Math.max(18, barLengthToWidth(clip.lengthBars, zoomLevel));

  return (
    <div
      data-clip-block="true"
      onClick={(event) => {
        event.stopPropagation();
        onSelect();
      }}
      onMouseDown={onMoveStart}
      onContextMenu={onContextMenu}
      className={`absolute top-2 bottom-2 z-10 overflow-hidden rounded-md border border-white/12 shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_6px_18px_rgba(0,0,0,0.16)] ${
        isMoving || isSelected ? 'opacity-90 ring-2 ring-white/30' : ''
      }`}
      style={{
        left: `${clipLeft}px`,
        width: `${clipWidth}px`,
        backgroundImage: sectionAccent(clip.section, colorIndex)
      }}
    >
      {clip.lengthBars >= 2 ? (
        <>
          <div className="truncate px-3 pt-2 text-[10px] uppercase tracking-[0.16em] text-white/72">
            {clip.section}
          </div>
          <div className="mt-1 truncate px-3 text-xs text-white/92">{clip.pattern}</div>
        </>
      ) : (
        <div className="flex h-full items-center justify-center text-[10px] uppercase tracking-[0.16em] text-white/78">
          {clip.section.slice(0, 1)}
        </div>
      )}
      <button
        type="button"
        onMouseDown={(event) => onResizeStart('start', event)}
        className="absolute inset-y-0 left-0 w-2 cursor-ew-resize border-r border-white/10 bg-black/12 transition hover:bg-black/20"
        aria-label={`Resize ${clip.pattern} from start`}
      />
      <button
        type="button"
        onMouseDown={(event) => onResizeStart('end', event)}
        className="absolute inset-y-0 right-0 w-2 cursor-ew-resize border-l border-white/10 bg-black/12 transition hover:bg-black/20"
        aria-label={`Resize ${clip.pattern} from end`}
      />
    </div>
  );
}
