import { PX_PER_BAR, type TimelineClipView } from "./model";

type MidiClipProps = {
  clip: TimelineClipView;
  color: string;
};

export function MidiClip({ clip, color }: MidiClipProps) {
  return (
    <div
      className="absolute top-1 bottom-1 overflow-hidden border border-white/10"
      style={{
        left: clip.startBar * PX_PER_BAR,
        width: Math.max(8, clip.lengthBars * PX_PER_BAR),
        background: `${color}1f`,
      }}
    >
      {clip.marks.map((mark, index) => {
        const width = Math.max(clip.kind === "drums" ? 2 : 5, (mark.endBar - mark.startBar) * PX_PER_BAR);
        const height =
          clip.kind === "drums" ? 7 + mark.intensity * 14 : clip.kind === "pads" ? "100%" : 9 + mark.intensity * 16;
        return (
          <div
            key={`${clip.id}-${index}`}
            className="absolute"
            style={{
              left: Math.max(0, (mark.startBar - clip.startBar) * PX_PER_BAR),
              width,
              height,
              bottom: clip.kind === "pads" ? 0 : 3,
              top: clip.kind === "pads" ? 0 : undefined,
              background: color,
              opacity: 0.4 + mark.intensity * 0.55,
            }}
          />
        );
      })}
    </div>
  );
}
