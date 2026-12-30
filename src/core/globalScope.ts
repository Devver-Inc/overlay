/**
 * Global scope utilities
 * Provides a safe reference to the global object across different environments
 * (browser, Node.js, Web Workers, etc.)
 */

type GlobalScope = typeof globalThis & {
  scrollX?: number;
  scrollY?: number;
  innerWidth?: number;
  innerHeight?: number;
  scrollTo?: (options: ScrollToOptions) => void;
  addEventListener?: (
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: AddEventListenerOptions
  ) => void;
  removeEventListener?: (
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: EventListenerOptions
  ) => void;
  location?: Location;
};

/**
 * Safe global scope reference that works in all JavaScript environments
 */
export const globalScope: GlobalScope =
  typeof globalThis !== "undefined"
    ? globalThis
    : typeof window !== "undefined"
      ? (window as unknown as GlobalScope)
      : typeof self !== "undefined"
        ? (self as unknown as GlobalScope)
        : ({} as GlobalScope);

/**
 * Get current scroll position
 */
export function getScrollPosition(): { x: number; y: number } {
  return {
    x: globalScope.scrollX ?? 0,
    y: globalScope.scrollY ?? 0,
  };
}

/**
 * Get viewport dimensions
 */
export function getViewportSize(): { width: number; height: number } {
  return {
    width: globalScope.innerWidth ?? 800,
    height: globalScope.innerHeight ?? 600,
  };
}

/** Keep hash-router paths while ignoring document fragments and root aliases. */
export function normalizePageUrl(pageUrl: string): string {
  try {
    const url = new URL(pageUrl, globalScope.location?.href);
    if (!/^#!?\/.+/.test(url.hash)) url.hash = "";
    return url.toString();
  } catch {
    return pageUrl.split("#")[0];
  }
}

/**
 * Same site, or another preview of the same project:
 * `<branch>--<service>--<projectId>.preview.<domain>`.
 */
export function isSameProjectUrl(pageUrl: string, currentUrl = globalScope.location?.href ?? ""): boolean {
  try {
    const target = new URL(pageUrl, currentUrl);
    const current = new URL(currentUrl);
    if (!/^https?:$/.test(target.protocol)) return false;
    if (target.origin === current.origin) return true;
    const project = current.host.match(/--([0-9a-f]{24}\.preview\..+)$/)?.[1];
    return target.protocol === "https:" && project !== undefined && target.host.endsWith(`--${project}`);
  } catch {
    return false;
  }
}

export function getPageUrl(): string {
  return normalizePageUrl(globalScope.location?.href ?? "");
}

/**
 * Smooth scroll to a position
 */
export function scrollTo(x: number, y: number): void {
  try {
    globalScope.scrollTo?.({ top: y, left: x, behavior: "smooth" });
  } catch {
    // Ignore scroll failures in restricted environments
  }
}

/**
 * Watch for URL changes (works with SPAs using pushState/replaceState)
 */
export function watchUrlChanges(callback: () => void): () => void {
  let onChange: (() => void) | undefined = callback;
  // Handle browser back/forward
  const handlePopState = () => onChange?.();
  globalScope.addEventListener?.("popstate", handlePopState);

  // Intercept pushState and replaceState for SPA routers
  const originalPushState = history.pushState;
  const originalReplaceState = history.replaceState;

  const pushState: History["pushState"] = function (...args) {
    originalPushState.apply(history, args);
    onChange?.();
  };

  const replaceState: History["replaceState"] = function (...args) {
    originalReplaceState.apply(history, args);
    onChange?.();
  };
  history.pushState = pushState;
  history.replaceState = replaceState;

  // Handle hash changes
  const handleHashChange = () => onChange?.();
  globalScope.addEventListener?.("hashchange", handleHashChange);

  // Return cleanup function
  return () => {
    onChange = undefined;
    globalScope.removeEventListener?.("popstate", handlePopState);
    globalScope.removeEventListener?.("hashchange", handleHashChange);
    // A host router may have installed its own wrappers since initialization.
    if (history.pushState === pushState) history.pushState = originalPushState;
    if (history.replaceState === replaceState) history.replaceState = originalReplaceState;
  };
}
