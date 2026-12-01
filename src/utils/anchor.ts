/**
 * Anchor utilities for comment positioning
 * Handles robust anchoring of comments to DOM elements
 */

import { getScrollPosition } from "../core/globalScope";
import { isCommentUi } from "./sanitize";

/** Safe data attributes to use for element identification */
const SAFE_ATTRS = ["data-devver-anchor", "data-id", "data-testid", "data-name"];
const LABEL_GUARD = /\/\*devver-anchor-v1:([a-f0-9]+)\*\/$/;

/**
 * Escape a string for use in CSS selectors
 */
function escapeCss(value: string): string {
  if (typeof CSS !== "undefined" && CSS.escape) {
    return CSS.escape(value);
  }
  return value.replace(/[^a-zA-Z0-9_-]/g, "\\$&");
}

/**
 * Return the element matched by a selector only when it is unique on the page.
 * Invalid or ambiguous selectors must never be used as anchors.
 */
function getUniqueElement(selector: string): Element | null {
  try {
    const matches = document.querySelectorAll(selector);
    return matches.length === 1 ? matches.item(0) : null;
  } catch {
    return null;
  }
}

/**
 * Check that a selector uniquely identifies the expected element.
 */
function isUniqueSelectorFor(selector: string, element: Element): boolean {
  return getUniqueElement(selector) === element;
}

/**
 * Find a stable selector for an element when one is globally unique.
 */
function getIdentitySelectors(element: Element): string[] {
  const selectors = element.id ? [`#${escapeCss(element.id)}`] : [];
  for (const attr of SAFE_ATTRS) {
    const val = element.getAttribute(attr);
    if (val) selectors.push(`[${attr}="${escapeCss(val)}"]`);
  }
  return selectors;
}

function getStableSelector(element: Element): string | undefined {
  if (element === document.documentElement) return "html";
  if (element === document.body) return "body";
  return getIdentitySelectors(element).find((selector) => isUniqueSelectorFor(selector, element));
}

/**
 * Build the element segment of a structural selector.
 */
function getStructuralSegment(element: Element): string {
  const tag = element.localName;
  const parent = element.parentElement;

  if (!parent) return tag;

  const siblings = Array.from(parent.children).filter(
    (sibling) => sibling.tagName === element.tagName,
  );

  if (siblings.length <= 1) return tag;

  return `${tag}:nth-of-type(${siblings.indexOf(element) + 1})`;
}

function getLabelFingerprint(element: Element): string | undefined {
  const label = (element.getAttribute("aria-label") ?? element.textContent ?? "")
    .trim().replace(/\s+/g, " ").slice(0, 160);
  if (!label) return undefined;

  let hash = 2166136261;
  for (let index = 0; index < label.length; index++) {
    hash = Math.imul(hash ^ label.charCodeAt(index), 16777619);
  }
  return (hash >>> 0).toString(16);
}

function findLabeledElement(selector: string, fingerprint: string): Element | null {
  const [scope, ...segments] = selector.split(" > ");
  const tag = segments.at(-1)?.split(":")[0];
  const root = getUniqueElement(scope);
  if (!root || !tag || !/^[a-zA-Z0-9_-]+$/.test(tag)) return null;

  let match: Element | null = null;
  for (const candidate of root.getElementsByTagName(tag)) {
    if (getLabelFingerprint(candidate) !== fingerprint) continue;
    if (match) return null;
    match = candidate;
  }
  return match;
}

function resolveAnchorElement(selector: string): Element | null {
  const guard = LABEL_GUARD.exec(selector);
  if (!guard) return getUniqueElement(selector);

  const path = selector.slice(0, guard.index);
  // A positional match alone is insufficient after a remount: two identical
  // labels must remain ambiguous rather than selecting the first one.
  return findLabeledElement(path, guard[1]);
}

/** Identity excludes presentation text, but includes keys on virtualized rows. */
function getIdentity(element: Element): string {
  const identity: string[][] = [];
  for (let current: Element | null = element; current; current = current.parentElement) {
    const values = ["id", ...SAFE_ATTRS, "href"].map((attr) => current!.getAttribute(attr) ?? "");
    if (values.some(Boolean)) identity.push(values);
  }
  return JSON.stringify(identity);
}

interface ResolvedAnchor {
  element: Element | null;
  knownElement?: Element;
  identity?: string;
  revision: number;
}

/** One cache per overlay, shared by comments referencing the same selector. */
export class AnchorResolver {
  private readonly anchors = new Map<string, ResolvedAnchor>();
  private measurements = new WeakMap<Element, DOMRect>();
  private revision = 0;
  public readonly targets = new Set<Element>();

  public invalidate(): void {
    this.revision++;
  }

  public clear(): void {
    this.anchors.clear();
    this.targets.clear();
    this.beginFrame();
  }

  public beginFrame(): void {
    this.measurements = new WeakMap();
    this.targets.clear();
  }

  public seed(anchor: AnchorData): void {
    if (!anchor.anchorSelector || !anchor.element?.isConnected ||
      anchor.identity !== getIdentity(anchor.element)) return;
    this.anchors.set(anchor.anchorSelector, {
      element: anchor.element,
      knownElement: anchor.element,
      identity: anchor.identity,
      revision: this.revision,
    });
  }

  public retain(selectors: Set<string>): void {
    for (const selector of this.anchors.keys()) {
      if (!selectors.has(selector)) this.anchors.delete(selector);
    }
  }

  public resolve(selector: string): Element | null {
    let cached = this.anchors.get(selector);
    if (!cached || cached.revision !== this.revision ||
      (cached.element && !cached.element.isConnected)) {
      // Reordering and label updates preserve the actual node. A changed row key
      // must not silently move a comment onto a different business entity.
      const previous = cached?.element ?? cached?.knownElement;
      const element = previous?.isConnected && cached?.identity === getIdentity(previous)
        ? previous
        : resolveAnchorElement(selector);
      const identity = element ? getIdentity(element) : undefined;
      cached = {
        element: cached?.identity && identity !== cached.identity ? null : element,
        knownElement: element && (!cached?.identity || identity === cached.identity)
          ? element : previous?.isConnected ? previous : undefined,
        identity: cached?.identity ?? identity,
        revision: this.revision,
      };
      this.anchors.set(selector, cached);
    }
    if (cached.element) this.targets.add(cached.element);
    return cached.element;
  }

  public measure(element: Element): DOMRect {
    let rect = this.measurements.get(element);
    if (!rect) {
      rect = element.getBoundingClientRect();
      this.measurements.set(element, rect);
    }
    return rect;
  }
}

/**
 * Clamp a value between 0 and 1, or return undefined if invalid
 */
export function clamp01(value: number | undefined): number | undefined {
  if (value === undefined || Number.isNaN(value)) return undefined;
  return Math.min(1, Math.max(0, value));
}

/**
 * Generate a CSS selector for an element
 * Prioritizes unique IDs/data attributes, including on ancestors, then falls
 * back to a full structural path. A non-unique selector is never returned.
 */
export function generateSelector(element: Element): string | undefined {
  const parts: string[] = [];
  const identities = getIdentitySelectors(element);
  let current: Element | null = element;

  while (current) {
    const stableSelector = getStableSelector(current);
    if (stableSelector) {
      if (current === element) return stableSelector;

      const scopedIdentity = identities
        .map((identity) => `${stableSelector} ${identity}`)
        .find((selector) => isUniqueSelectorFor(selector, element));
      if (scopedIdentity) return scopedIdentity;

      const path = [stableSelector, ...parts].join(" > ");
      if (isUniqueSelectorFor(path, element)) {
        const fingerprint = getLabelFingerprint(element);
        if (fingerprint && findLabeledElement(path, fingerprint) === element) {
          // A CSS comment carries the optional guard through the existing API
          // field while keeping the selector valid for older overlays.
          return `${path}/*devver-anchor-v1:${fingerprint}*/`;
        }
        return path;
      }
    }

    parts.unshift(getStructuralSegment(current));
    current = current.parentElement;
  }

  const selector = parts.join(" > ");
  return selector && isUniqueSelectorFor(selector, element) ? selector : undefined;
}

/**
 * Anchor data for a comment
 * Contains all information needed to position a comment relative to the page
 */
export interface AnchorData {
  /** Runtime-only identity; never sent to the API or localStorage. */
  element?: Element;
  identity?: string;
  /** Absolute page X coordinate at time of creation */
  pageX: number;
  /** Absolute page Y coordinate at time of creation */
  pageY: number;
  /** Normalized X position (0-1) relative to document width */
  normX?: number;
  /** Normalized Y position (0-1) relative to document height */
  normY?: number;
  /** CSS selector of the anchor element */
  anchorSelector?: string;
  /** Relative X offset within the anchor element (0-1) */
  anchorOffsetX?: number;
  /** Relative Y offset within the anchor element (0-1) */
  anchorOffsetY?: number;
}

/**
 * Build anchor data from a mouse event
 * Captures all positioning information for robust comment placement
 */
export function buildAnchorData(event: MouseEvent): AnchorData {
  const pageX = event.pageX;
  const pageY = event.pageY;
  const doc = document.documentElement;

  // Normalized coordinates (fallback positioning)
  const normX = doc.scrollWidth ? pageX / doc.scrollWidth : undefined;
  const normY = doc.scrollHeight ? pageY / doc.scrollHeight : undefined;

  // Try to find anchor element at click position
  const hit = document.elementFromPoint(event.clientX, event.clientY);
  const target = hit?.closest("button, a[href], label, [role='button']") ?? hit;

  if (!target || isCommentUi(target)) {
    return { pageX, pageY, normX, normY };
  }

  // Generate selector and calculate relative offsets
  const selector = generateSelector(target);
  const rect = target.getBoundingClientRect();
  const offsetX = clamp01(rect.width ? (event.clientX - rect.left) / rect.width : undefined);
  const offsetY = clamp01(rect.height ? (event.clientY - rect.top) / rect.height : undefined);

  return {
    element: target,
    identity: getIdentity(target),
    pageX,
    pageY,
    normX,
    normY,
    anchorSelector: selector,
    anchorOffsetX: offsetX,
    anchorOffsetY: offsetY,
  };
}

/**
 * Interface for objects with anchor data (like CommentItem)
 */
export interface Anchorable {
  x: number;
  y: number;
  normX?: number;
  normY?: number;
  anchorSelector?: string;
  anchorOffsetX?: number;
  anchorOffsetY?: number;
}

/**
 * Resolve a pin in document coordinates. A missing target has no position.
 * Coordinate-only comments continue to use their original fallback.
 */
export function resolveAbsolutePosition(item: Anchorable, resolver?: AnchorResolver): { x: number; y: number } | null {
  if (item.anchorSelector) {
    const target = resolver ? resolver.resolve(item.anchorSelector) : resolveAnchorElement(item.anchorSelector);
    const rect = target ? (resolver ? resolver.measure(target) : target.getBoundingClientRect()) : undefined;
    if (!rect?.width || !rect.height) return null;

    const scroll = getScrollPosition();
    return {
      x: rect.left + rect.width * (clamp01(item.anchorOffsetX) ?? 0.5) + scroll.x,
      y: rect.top + rect.height * (clamp01(item.anchorOffsetY) ?? 0.5) + scroll.y,
    };
  }

  const doc = document.documentElement;
  return {
    x: item.normX !== undefined && doc.scrollWidth ? item.normX * doc.scrollWidth : item.x,
    y: item.normY !== undefined && doc.scrollHeight ? item.normY * doc.scrollHeight : item.y,
  };
}
