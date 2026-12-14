export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const defaultBundle = new URL('../public/devver-overlay.iife.js', import.meta.url);
defaultBundle.searchParams.set('test-run', crypto.randomUUID());

export async function waitFor(condition, message) {
  const end = performance.now() + 4000;
  while (!condition()) {
    if (performance.now() > end) throw new Error(message);
    await sleep(20);
  }
}

export const pins = (preview) => [...preview.shadow.querySelectorAll(".devver-comment-pin:not(.devver-comment-pin-preview)")];

export function pinOver(preview, element, index = 0) {
  const rect = element.getBoundingClientRect();
  const pin = pins(preview)[index];
  return pin && Math.abs(parseFloat(pin.style.left) - rect.left - rect.width / 2) < 2 &&
    Math.abs(parseFloat(pin.style.top) - rect.top - rect.height / 2) < 2;
}

export async function openPreview(html, options = {}) {
  const frame = document.createElement("iframe");
  frame.title = "Isolated overlay test";
  frame.style.cssText = "width:820px;height:430px";
  const url = options.url ? new URL(options.url) : new URL(`./fixtures/overlay-host.html?test=${crypto.randomUUID()}`, location.href);
  if (options.hash) url.hash = options.hash;
  await new Promise((resolve) => {
    frame.onload = resolve;
    frame.src = url;
    document.body.append(frame);
  });
  const win = frame.contentWindow;
  const doc = win.document;
  doc.body.innerHTML = html;
  const comments = options.comments?.(win) ?? [];
  win.fetch = async (url, request) => {
    if (!String(url).startsWith("https://example.invalid/api/")) return new win.Response("", { status: 404 });
    if (request?.method === "POST") {
      const { content, position } = JSON.parse(request.body);
      const comment = { id: crypto.randomUUID(), content, position, createdAt: new Date().toISOString(), author: { name: "Reviewer" } };
      comments.push(comment);
      return win.Response.json(comment);
    }
    return win.Response.json({ data: comments });
  };
  options.beforeLoad?.(win);
  const metrics = { queries: 0, rects: 0, writes: 0, frames: 0, durations: [] };
  if (options.instrument) {
    const query = win.Document.prototype.querySelectorAll;
    win.Document.prototype.querySelectorAll = function (...args) { metrics.queries++; return query.apply(this, args); };
    const rect = win.Element.prototype.getBoundingClientRect;
    win.Element.prototype.getBoundingClientRect = function (...args) { metrics.rects++; return rect.apply(this, args); };
    const raf = win.requestAnimationFrame.bind(win);
    win.requestAnimationFrame = (callback) => raf((time) => {
      const start = win.performance.now();
      metrics.frames++;
      try { callback(time); } finally { metrics.durations.push(win.performance.now() - start); }
    });
  }
  const bundle = options.bundle ?? defaultBundle.href;
  await new Promise((resolve, reject) => {
    const script = doc.createElement("script");
    script.onload = resolve;
    script.onerror = () => reject(new Error(`Unable to load ${bundle}`));
    script.src = bundle;
    if (options.nonce) script.nonce = options.nonce;
    doc.body.append(script);
  });
  const shadow = doc.querySelector("#devver-overlay-root").shadowRoot;
  const observer = new win.MutationObserver((records) => { metrics.writes += records.length; });
  if (options.instrument) observer.observe(shadow, { subtree: true, attributes: true, childList: true, characterData: true });
  if (!options.local) {
    win.DevverOverlay.configureComments({ mode: "api", baseUrl: "https://example.invalid/api", projectId: "overlay-tests" });
  }
  await sleep(100);
  return {
    win, doc, frame, shadow, comments, metrics,
    resetMetrics() {
      observer.takeRecords();
      Object.assign(metrics, { queries: 0, rects: 0, writes: 0, frames: 0, durations: [] });
    },
    close() { observer.disconnect(); win.DevverOverlay.destroy?.(); frame.remove(); },
  };
}

export async function commentOn(preview, element) {
  preview.win.DevverOverlay.enableComments();
  const rect = element.getBoundingClientRect();
  const point = { clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 };
  preview.doc.elementFromPoint(point.clientX, point.clientY).dispatchEvent(new preview.win.MouseEvent("click", {
    ...point, bubbles: true, composed: true, cancelable: true,
  }));
  preview.shadow.querySelector("textarea").value = "Review anchor";
  preview.shadow.querySelector("form").requestSubmit();
  await waitFor(() => pins(preview).length === 1, "Comment not rendered");
}

export function dto(win, id, anchor) {
  return {
    id: String(id), content: `Comment ${id}`, createdAt: new Date().toISOString(), author: { name: "Reviewer" },
    position: { pageUrl: win.location.href, anchor, normX: .5, normY: .5, anchorOffsetX: .5, anchorOffsetY: .5 },
  };
}
