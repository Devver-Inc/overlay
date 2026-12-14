import { REPLAY_ENGINE, REPLAY_PROTOCOL, type RecorderModule, type ReplayDraft } from "./types";
import { escapeHtml } from "../utils/sanitize";

const script = document.currentScript instanceof HTMLScriptElement ? document.currentScript : undefined;
const baseUrl = script?.src || new URL("/", location.href).href;
const nonce = script?.nonce;
const loads = new Map<string, Promise<RecorderModule>>();
export const moduleUrl = (name: "recorder" | "player"): string => {
  const entry = new URL(baseUrl), url = new URL(`devver-${name}.iife.js`, entry);
  url.search = entry.search;
  return url.href;
};

export function loadRecorder(url = moduleUrl("recorder")): Promise<RecorderModule> {
  const existing = globalThis.__DEVVER_DOM_RECORDER__;
  if (existing) return existing.protocol === REPLAY_PROTOCOL && existing.engine === REPLAY_ENGINE
    ? Promise.resolve(existing) : Promise.reject(new Error("La version du moteur DOM est incompatible. Rechargez la page."));
  const cached = loads.get(url);
  if (cached) return cached;
  const pending = new Promise<RecorderModule>((resolve, reject) => {
    const element = document.createElement("script");
    element.src = url;
    element.dataset.devverRecorder = "";
    if (nonce) element.nonce = nonce;
    let done = false;
    const finish = (error?: Error): void => {
      if (done) return;
      done = true;
      clearTimeout(timer); element.onload = element.onerror = null;
      const loaded = globalThis.__DEVVER_DOM_RECORDER__;
      if (!error && loaded?.protocol === REPLAY_PROTOCOL && loaded.engine === REPLAY_ENGINE) resolve(loaded);
      else { element.remove(); reject(error ?? new Error("Le moteur DOM chargé est incompatible.")); }
    };
    const timer = setTimeout(() => finish(new Error("Le moteur DOM n’a pas répondu. Réessayez.")), 10_000);
    element.onload = () => finish();
    element.onerror = () => finish(new Error("Impossible de charger le moteur DOM."));
    document.head.append(element);
  });
  loads.set(url, pending);
  void pending.catch(() => { if (loads.get(url) === pending) loads.delete(url); });
  return pending;
}

/** Trusted player shell; only its nested, script-disabled iframe holds replay data. */
export function mountReplay(container: HTMLElement, draft: ReplayDraft, url = moduleUrl("player")): () => void {
  const frame = document.createElement("iframe");
  frame.title = "Lecteur du replay DOM";
  frame.className = "devver-replay-player";
  frame.setAttribute("sandbox", "allow-scripts allow-same-origin");
  frame.referrerPolicy = "no-referrer";
  frame.setAttribute("allow", "camera 'none'; microphone 'none'; geolocation 'none'");
  const token = nonce && /^[a-z\d+/_=-]{1,256}$/i.test(nonce) ? nonce : crypto.randomUUID().replace(/-/g, "");
  const policy = `default-src 'none'; script-src 'nonce-${token}'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; font-src 'none'; media-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src about:`;
  frame.srcdoc = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${escapeHtml(policy)}"><title>Replay DOM</title><body><script nonce="${token}" src="${escapeHtml(url)}"><\/script></body>`;
  let closed = false, channel: MessageChannel | undefined;
  const status = container.querySelector<HTMLElement>("[data-replay-player-status]")!;
  const timer = setTimeout(() => {
    if (closed) return;
    container.dataset.replayState = "error";
    status.textContent = "Le lecteur n’a pas pu être chargé. Fermez puis réessayez.";
  }, 10_000);
  const initialize = (event: MessageEvent): void => {
    if (closed || event.source !== frame.contentWindow || event.data?.type !== "devver-replay-ready" || event.data.protocol !== REPLAY_PROTOCOL || channel) return;
    window.removeEventListener("message", initialize);
    channel = new MessageChannel();
    channel.port1.onmessage = event => {
      if (closed || event.data?.protocol !== REPLAY_PROTOCOL) return;
      if (event.data.type === "close") { container.dispatchEvent(new CustomEvent("devver-replay-close", {bubbles:true})); return; }
      if (event.data.type !== "state" || !["ready", "error", "playing", "paused", "seeked", "finished"].includes(event.data.state)) return;
      clearTimeout(timer);
      container.dataset.replayState = event.data.state;
      if (event.data.detail) container.dataset.replayError = String(event.data.detail).slice(0, 400);
      container.dataset.replayApplied = String(Number(event.data.applied) || 0);
      status.textContent = event.data.state === "error" ? "Impossible de lire ce replay." : "";
    };
    frame.contentWindow!.postMessage({type: "devver-replay-init", protocol: REPLAY_PROTOCOL, blob: draft.blob}, "*", [channel.port2]);
  };
  window.addEventListener("message", initialize);
  container.append(frame);
  container.dataset.replayState = "loading";
  return () => {
    closed = true;
    clearTimeout(timer);
    window.removeEventListener("message", initialize);
    channel?.port1.close(); channel?.port2.close();
    frame.remove();
  };
}
