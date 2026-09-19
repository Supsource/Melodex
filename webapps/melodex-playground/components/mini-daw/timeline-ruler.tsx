import { PX_PER_BAR } from "./model";

type TimelineRulerProps = {
  durationBars: number;
  sections: { id: string; type: string; startBar: number; length: number }[];
};

export function TimelineRuler({ durationBars, sections }: TimelineRulerProps) {
  return (
    <div className="relative h-7 border-b border-white/10 bg-[#10131a]">
      {sections.map((section) => (
        <div
          key={section.id}
          className="absolute top-0 h-3 overflow-hidden text-[9px] uppercase tracking-wide text-white/30"
          style={{
            left: section.startBar * PX_PER_BAR + 2,
            width: Math.max(0, section.length * PX_PER_BAR - 4),
          }}
        >
          {section.type}
        </div>
      ))}
      {Array.from({ length: durationBars }, (_, index) => (
        <div key={index} className="absolute inset-y-0" style={{ left: index * PX_PER_BAR, width: PX_PER_BAR }}>
          <div className="absolute inset-y-0 left-0 border-l border-white/15" />
          <span className="absolute bottom-0.5 left-1 text-[10px] tabular-nums text-white/55">{index + 1}</span>
        </div>
      ))}
    </div>
  );
}
