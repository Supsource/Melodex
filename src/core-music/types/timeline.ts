export interface TimeCoord {
  bar: number;
  beat: number;
  sixteenth: number;
  tick: number;
}

export interface ViewportWindow {
  startBar: number;
  endBar: number;
  trackIds?: string[];
}

export interface PixelCoord {
  x: number;
  y: number;
}

export interface ClipLayout {
  leftPx: number;
  widthPx: number;
  topPx: number;
  heightPx: number;
}

export interface ZoomLevel {
  pxPerBeat: number;
  pxPerBar: number;
  label: string;
  snapResolution: 'bar' | 'beat' | '1/4' | '1/8' | '1/16' | '1/32';
}
