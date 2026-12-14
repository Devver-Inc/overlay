import { Replayer } from "@rrweb/replay";
import rrwebStyles from "@rrweb/replay/dist/style.css?inline";
import { decodeReplay } from "./codec";
import { ReplayPrivacy } from "./privacy";
import { REPLAY_PROTOCOL } from "./types";

const style = document.createElement("style");
style.textContent = rrwebStyles + `
*{box-sizing:border-box}html,body{margin:0;height:100%;background:#15171e;color:#f5f5f7;font:14px system-ui,sans-serif}
body{display:flex;flex-direction:column;padding:12px;gap:12px}#stage{flex:1;min-height:0;position:relative;overflow:hidden;background:#0d0f15;border-radius:8px}
.replayer-wrapper{position:absolute;transform-origin:top left}iframe{border:0}.replayer-mouse{z-index:99}#controls{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
button,select{font:inherit;padding:8px 12px;border:1px solid #444753;border-radius:7px;background:#282c37;color:white}button:focus-visible,select:focus-visible,input:focus-visible{outline:2px solid #a6b8ff}#seek{flex:1;min-width:100px}#status{margin:0;color:#d4d7e2}#time{font-variant-numeric:tabular-nums}`;
document.head.append(style);
document.body.innerHTML = `<div id="stage" aria-label="Page rejouée"></div><div id="controls"><button id="toggle" type="button">Lecture</button><input id="seek" type="range" min="0" max="1000" value="0" aria-label="Position de lecture"><output id="time">0:00</output><select id="speed" aria-label="Vitesse de lecture"><option value="0.5">0,5×</option><option value="1" selected>1×</option><option value="2">2×</option></select></div><p id="status" role="status">Chargement du replay…</p>`;
const stage = document.querySelector<HTMLElement>("#stage")!;
const toggle = document.querySelector<HTMLButtonElement>("#toggle")!;
const seek = document.querySelector<HTMLInputElement>("#seek")!;
const time = document.querySelector<HTMLOutputElement>("#time")!;
const status = document.querySelector<HTMLElement>("#status")!;
let port: MessagePort | undefined, replayer: Replayer | undefined;
let playing = false, duration = 0, tick = 0, applied = 0;
let viewWidth = 1, viewHeight = 1;
const send = (state: string, detail?: string): void => port?.postMessage({type: "state", state, applied, protocol: REPLAY_PROTOCOL, detail});
const fit = (): void => {
  if (!replayer) return;
  const scale = Math.min(stage.clientWidth / viewWidth, stage.clientHeight / viewHeight, 1);
  Object.assign(replayer.wrapper.style, {width:`${viewWidth}px`, height:`${viewHeight}px`, transform:`scale(${scale})`, left:`${(stage.clientWidth-viewWidth*scale)/2}px`, top:`${(stage.clientHeight-viewHeight*scale)/2}px`});
};
const update = (): void => {
  const current = Math.max(0, Math.min(duration, replayer?.getCurrentTime() ?? 0));
  seek.value = String(duration ? current / duration * 1000 : 0);
  time.textContent = `${Math.floor(current / 60000)}:${String(Math.floor(current / 1000) % 60).padStart(2, "0")} / ${Math.floor(duration / 60000)}:${String(Math.floor(duration / 1000) % 60).padStart(2, "0")}`;
};
toggle.onclick = () => {
  if (!replayer) return;
  if (playing) replayer.pause(); else replayer.play(replayer.getCurrentTime() >= duration ? 0 : replayer.getCurrentTime());
  playing = !playing;
  toggle.textContent = playing ? "Pause" : "Lecture";
  send(playing ? "playing" : "paused");
};
seek.oninput = () => {
  const position = Number(seek.value) / 1000 * duration;
  // rrweb applies synchronous seek events strictly before the requested offset.
  // Include mutations sharing the final timestamp when seeking to the end.
  const offset = position === duration ? position + 1 : position;
  if (playing) replayer?.play(offset); else replayer?.pause(offset);
  update(); send("seeked");
};
document.querySelector<HTMLSelectElement>("#speed")!.onchange = event => replayer?.setConfig({speed: Number((event.target as HTMLSelectElement).value)});
document.addEventListener("keydown", event => { if (event.key === "Escape") port?.postMessage({type: "close", protocol: REPLAY_PROTOCOL}); });
new ResizeObserver(fit).observe(stage);
window.addEventListener("pagehide", () => { clearInterval(tick); replayer?.destroy(); port?.close(); }, {once: true});

const initialize = async (event: MessageEvent): Promise<void> => {
  if (event.source !== parent || event.data?.type !== "devver-replay-init" || event.data.protocol !== REPLAY_PROTOCOL || !event.ports[0]) return;
  window.removeEventListener("message", initialize);
  port = event.ports[0];
  try {
    const doc = await decodeReplay(event.data.blob);
    const privacy = new ReplayPrivacy(true, undefined, doc.privacy === "strict-v1", doc.privacy !== "unmasked-v1");
    const events = doc.events.map(value => privacy.event(value)).filter(value => value !== undefined);
    privacy.clear();
    // rrweb opens a new document when rebuilding full snapshots. Re-declare the
    // content policy first in every recorded head, independently of inheritance.
    const protect = (value: unknown): void => {
      if (!value || typeof value !== "object") return;
      const node = value as {tagName?: string; childNodes?: unknown[]};
      if (!Array.isArray(node.childNodes)) return;
      if (node.tagName === "head") node.childNodes.unshift({type:2, id:1_000_001, tagName:"meta", childNodes:[], attributes:{"http-equiv":"Content-Security-Policy", content:"default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src 'none'; connect-src 'none'; font-src 'none'; media-src 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'"}});
      for (const child of node.childNodes) protect(child);
    };
    for (const event of events) {
      if (event.type === 2) protect(event.data.node);
      if (event.type === 3 && event.data.source === 0) for (const addition of event.data.adds as {node: unknown}[]) protect(addition.node);
    }
    duration = doc.durationMs;
    const metadata = events.find(value => value.type === 4)?.data;
    viewWidth = Math.max(1, Number(metadata?.width) || 800);
    viewHeight = Math.max(1, Number(metadata?.height) || 600);
    replayer = new Replayer(events as ConstructorParameters<typeof Replayer>[0], {
      root: stage, showWarning: false, showDebug: false, loadTimeout: 0,
      triggerFocus: false, UNSAFE_replayCanvas: false, mouseTail: false,
      useVirtualDom: false, pauseAnimation: true,
      insertStyleRules: ["*{animation:none!important;transition:none!important}", "a,input,button,select,textarea{pointer-events:none!important}"],
    });
    if (replayer.iframe.getAttribute("sandbox") !== "allow-same-origin") throw new Error("Isolation du lecteur incompatible.");
    replayer.iframe.style.pointerEvents = "none";
    replayer.on("resize", value => { const size = value as {width: number; height: number}; viewWidth = size.width; viewHeight = size.height; fit(); });
    replayer.on("event-cast", () => { applied++; });
    replayer.on("finish", () => { playing = false; toggle.textContent = "Lecture"; update(); send("finished"); });
    await new Promise<void>((resolve, reject) => {
      const failure = (event: ErrorEvent): void => { clearTimeout(deadline); window.removeEventListener("error", failure); reject(new Error(event.message)); };
      const deadline = setTimeout(() => { window.removeEventListener("error", failure); reject(new Error("La reconstruction n’a pas répondu.")); }, 3000);
      window.addEventListener("error", failure);
      replayer!.on("fullsnapshot-rebuilded", () => { clearTimeout(deadline); window.removeEventListener("error", failure); resolve(); });
      replayer!.pause(0);
    });
    fit(); update();
    status.textContent = doc.privacy === "unmasked-v1" ? "Textes et saisies non masqués" : doc.privacy === "strict-v1" ? "Textes et saisies masqués" : "Textes visibles · saisies masquées (ancien format)";
    tick = window.setInterval(update, 100);
    send("ready");
  } catch (error) {
    replayer?.destroy();
    status.textContent = "Impossible de lire ce replay.";
    toggle.disabled = seek.disabled = true;
    send("error", String(error));
  }
};
window.addEventListener("message", initialize);
if (parent !== window) parent.postMessage({type: "devver-replay-ready", protocol: REPLAY_PROTOCOL}, "*");
