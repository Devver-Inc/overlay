import html2canvas from "html2canvas-pro";
import type { PageRenderer } from "./types";

const renderPage: PageRenderer = async (region, signal) => {
  signal.throwIfAborted();
  const scale = Math.min(devicePixelRatio || 1, 2, 1600 / Math.max(region.width, region.height));
  return html2canvas(document.documentElement, {
    x: scrollX + region.x,
    y: scrollY + region.y,
    width: region.width,
    height: region.height,
    scrollX,
    scrollY,
    windowWidth: innerWidth,
    windowHeight: innerHeight,
    scale,
    signal,
    logging: false,
    allowTaint: false,
    useCORS: true,
    imageTimeout: 5000,
    removeContainer: true,
    ignoreElements: (element) => element.id === "devver-overlay-root" ||
      element.hasAttribute("data-devver-capture-ui"),
    onclone: (cloned) => {
      // Remove the UI from the cloned document even if the host page overrides
      // its visibility. No Devver content can be painted into the screenshot.
      cloned.querySelectorAll("#devver-overlay-root,[data-devver-capture-ui]")
        .forEach((element) => element.remove());
    },
  });
};

globalThis.__DEVVER_RENDER_PAGE__ = renderPage;
