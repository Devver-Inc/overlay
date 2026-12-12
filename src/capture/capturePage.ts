import type { PageRenderer } from "./types";
import { selectPageRegion } from "../ui/pageSelection";

const overlayScript = document.currentScript instanceof HTMLScriptElement ? document.currentScript : undefined;
const defaultRendererUrl = new URL("devver-capture.iife.js", overlayScript?.src || new URL("/", location.href)).href;
const scriptNonce = overlayScript?.nonce;
let loading: Promise<PageRenderer> | undefined;

function loadRenderer(url: string): Promise<PageRenderer> {
  if (globalThis.__DEVVER_RENDER_PAGE__) return Promise.resolve(globalThis.__DEVVER_RENDER_PAGE__);
  if (!loading) {
    const pending = new Promise<PageRenderer>((resolve, reject) => {
      const script = document.createElement("script");
      script.dataset.devverRenderer = "";
      script.src = url;
      if (scriptNonce) script.nonce = scriptNonce;
      const finish = (error?: Error): void => {
        clearTimeout(timeout);
        script.onload = script.onerror = null;
        if (error || !globalThis.__DEVVER_RENDER_PAGE__) {
          script.remove();
          reject(error ?? new Error("Le moteur de capture n’a pas pu être initialisé."));
        } else resolve(globalThis.__DEVVER_RENDER_PAGE__);
      };
      const timeout = setTimeout(() => finish(new Error("Le moteur de capture n’a pas répondu. Réessayez.")), 10000);
      script.onload = () => finish();
      script.onerror = () => finish(new Error("Impossible de charger le moteur de capture de cette page."));
      document.head.append(script);
    });
    loading = pending;
    void pending.catch(() => { if (loading === pending) loading = undefined; });
  }
  return loading;
}

function abortable<T>(pending: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = (): void => reject(new DOMException("Capture annulée", "AbortError"));
    if (signal.aborted) { abort(); return; }
    signal.addEventListener("abort", abort, { once: true });
    void pending.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

/** Captures only a user-selected region of the document hosting this overlay. */
export async function capturePage(host: HTMLElement, signal: AbortSignal, rendererUrl?: string): Promise<HTMLCanvasElement> {
  const operation = new AbortController();
  const cancel = (): void => operation.abort();
  signal.addEventListener("abort", cancel, { once: true });
  if (signal.aborted) operation.abort();
  const pageUrl = location.href;
  let selection: Awaited<ReturnType<typeof selectPageRegion>> | undefined;
  try {
    selection = await selectPageRegion(host, operation.signal, cancel);
    const selectedScroll = { x: scrollX, y: scrollY };
    const renderer = await abortable(loadRenderer(rendererUrl || defaultRendererUrl), operation.signal);
    operation.signal.throwIfAborted();
    if (location.href !== pageUrl || scrollX !== selectedScroll.x || scrollY !== selectedScroll.y) throw new DOMException("La page a changé", "AbortError");
    const canvas = await renderer(selection.region, operation.signal);
    if (operation.signal.aborted || location.href !== pageUrl || scrollX !== selectedScroll.x || scrollY !== selectedScroll.y) {
      canvas.width = canvas.height = 0;
      throw new DOMException("La page a changé", "AbortError");
    }
    return canvas;
  } finally {
    selection?.close();
    signal.removeEventListener("abort", cancel);
  }
}
