import { playheadOffsetPx } from "./model";

type PlayheadProps = {
  positionSeconds: number;
  durationSeconds: number;
  durationBars: number;
};

export function Playhead({ positionSeconds, durationSeconds, durationBars }: PlayheadProps) {
  const left = playheadOffsetPx(positionSeconds, durationSeconds, durationBars);
  return (
    <div className="pointer-events-none absolute inset-y-0 z-20 w-px bg-cyan-300" style={{ left }}>
      <div className="absolute -top-px -left-1 size-2 rotate-45 bg-cyan-300" />
    </div>
  );
}
