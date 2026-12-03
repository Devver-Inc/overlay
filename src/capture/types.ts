export interface PageRegion {
  /** Coordinates in the current viewport, in CSS pixels. */
  x: number;
  y: number;
  width: number;
  height: number;
}

export type PageRenderer = (region: PageRegion, signal: AbortSignal) => Promise<HTMLCanvasElement>;

declare global {
  // Lazy companion bundle. It always renders its own document.
  var __DEVVER_RENDER_PAGE__: PageRenderer | undefined;
}
