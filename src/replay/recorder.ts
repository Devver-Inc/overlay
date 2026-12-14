import { record } from "@rrweb/record";
import { watchUrlChanges } from "../core/globalScope";
import { ReplayPrivacy } from "./privacy";
import { readBounded } from "./codec";
import { REPLAY_ENGINE, REPLAY_MAX_COMPRESSED_BYTES, REPLAY_MAX_EVENTS, REPLAY_PROTOCOL, REPLAY_SCHEMA, type RecorderModule, type ReplayDraft } from "./types";

const recorder: RecorderModule = {
  protocol: REPLAY_PROTOCOL,
  engine: REPLAY_ENGINE,
  start(options) {
    if (typeof options.maskTexts !== "boolean") throw new Error("Le mode de masquage doit être choisi avant d’enregistrer.");
    const maskTexts = options.maskTexts;
    const privacyMode = maskTexts ? "strict-v1" : "unmasked-v1";
    if (typeof CompressionStream === "undefined" || typeof DecompressionStream === "undefined" || typeof CSSStyleSheet.prototype.replaceSync !== "function") throw new Error("Ce navigateur ne permet pas l’enregistrement DOM.");
    options.signal.throwIfAborted();
    if (document.hidden) throw new Error("Affichez cette page pour démarrer l’enregistrement.");
    const privacy = new ReplayPrivacy(false, id => {
      const node = record.mirror.getNode(id);
      if (!node) return false;
      if (node === options.host || options.host.contains(node)) return true;
      let root = node.getRootNode();
      while (root instanceof ShadowRoot) {
        if (root.host === options.host) return true;
        root = root.host.getRootNode();
      }
      return false;
    }, maskTexts, maskTexts);
    const encoder = new TextEncoder();
    const chunks: Uint8Array[] = [];
    let bytes = 0, count = 0, snapshot = false, first = 0, last = 0, routes = 0;
    let closed = false, saturated = false, failed: Error | undefined, stopRecording: (() => void) | undefined;
    let finished: Promise<ReplayDraft> | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopWatching = (): void => {};
    const started = performance.now();
    options.host.classList.add("devver-replay-excluded");
    const cleanup = (): void => {
      stopRecording?.(); stopRecording = undefined;
      record.mirror.reset();
      clearTimeout(timer);
      stopWatching();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      options.signal.removeEventListener("abort", discard);
      options.host.classList.remove("devver-replay-excluded");
    };
    const discard = (): void => {
      closed = true;
      cleanup();
      chunks.length = 0;
      privacy.clear();
    };
    const fail = (error: Error): void => {
      if (closed) return;
      failed = error;
      discard();
      options.onError(error);
    };
    const finish = (reason: ReplayDraft["reason"] = "manual"): Promise<ReplayDraft> => {
      if (finished) return finished;
      if (closed) return Promise.reject(new Error("Enregistrement annulé."));
      finished = (async () => {
        // Let pending mutation records reach rrweb before detaching its observers.
        await Promise.resolve();
        options.signal.throwIfAborted();
        if (closed) throw new DOMException("Enregistrement annulé", "AbortError");
        record.addCustomEvent("devver-stop", { index: routes });
        closed = true;
        cleanup();
        privacy.clear();
        if (!snapshot) throw new Error("La page n’a pas pu être enregistrée dans les limites du prototype.");
        const durationMs = Math.min(options.maxDurationMs, Math.max(0, last - first));
        const parts: BlobPart[] = [`{"schema":"${REPLAY_SCHEMA}","engine":"${REPLAY_ENGINE}","privacy":"${privacyMode}","durationMs":${durationMs},"events":[`];
        for (const [index, chunk] of chunks.entries()) { if (index) parts.push(","); parts.push(chunk as Uint8Array<ArrayBuffer>); }
        parts.push("]}");
        const source = new Blob(parts, { type: "application/json" });
        chunks.length = 0;
        if (source.size > options.maxBytes) throw new Error("L’enregistrement dépasse la limite autorisée.");
        const compressed = await readBounded(source.stream().pipeThrough(new CompressionStream("gzip")), REPLAY_MAX_COMPRESSED_BYTES);
        options.signal.throwIfAborted();
        return {schema: REPLAY_SCHEMA, engine: REPLAY_ENGINE, privacy: privacyMode, blob: new Blob([compressed as Uint8Array<ArrayBuffer>], {type: "application/gzip"}), durationMs, eventCount: count, uncompressedBytes: source.size, reason};
      })();
      void finished.then(draft => { if (!options.signal.aborted) options.onStop(draft); }, error => {
        chunks.length = 0;
        privacy.clear();
        if (!options.signal.aborted) options.onError(error instanceof Error ? error : new Error("Impossible de préparer le replay."));
      });
      return finished;
    };
    const autoStop = (reason: ReplayDraft["reason"]): void => { void finish(reason).catch(() => {}); };
    const onVisibility = (): void => { if (document.hidden) autoStop("hidden"); };
    const onPageHide = (): void => { discard(); options.onError(new Error("L’enregistrement s’arrête quand la page est rechargée ou quittée.")); };
    try {
      stopRecording = record({
        emit(value) {
          if (closed || failed || saturated) { Object.assign(value, {data:{}}); return; }
          try {
            const event = privacy.event(value);
            // rrweb keeps its last full snapshot for checkout bookkeeping.
            // Never leave an unsanitized event in that internal reference.
            Object.assign(value, {data: event?.data ?? {}});
            if (!event) return;
            if (!count) first = event.timestamp;
            event.timestamp = Math.max(last, Math.min(event.timestamp, first + options.maxDurationMs));
            const chunk = encoder.encode(JSON.stringify(event));
            if (event.type === 2) Object.assign(value, {data:{}});
            if (bytes + chunk.byteLength + 512 + count > options.maxBytes || count >= REPLAY_MAX_EVENTS) {
              saturated = true;
              queueMicrotask(() => autoStop("size"));
              return;
            }
            chunks.push(chunk); bytes += chunk.byteLength; count++;
            last = event.timestamp;
            if (event.type === 2) snapshot = true;
          } catch (error) {
            Object.assign(value, {data:{}});
            failed = error instanceof Error ? error : new Error("Impossible de protéger les données de cette page.");
            queueMicrotask(() => fail(failed!));
          }
        },
        blockSelector: ["#devver-overlay-root", "iframe", "frame", "canvas", "img", "picture", "audio", "video", "object", "embed", "foreignObject", "image", "use", ...(maskTexts ? ["[data-devver-private]", options.blockSelector] : [])].filter(Boolean).join(","),
        blockClass: maskTexts ? "rr-block" : /^$/,
        ignoreClass: maskTexts ? "rr-ignore" : "devver-replay-excluded",
        maskAllInputs: maskTexts,
        // rrweb otherwise masks passwords even with maskAllInputs:false.
        maskInputOptions: maskTexts ? undefined : {},
        maskTextSelector: maskTexts ? "*" : undefined,
        maskTextClass: maskTexts ? "rr-mask" : /^$/,
        maskInputFn: value => maskTexts ? value ? "••••" : "" : value,
        maskTextFn: value => maskTexts ? value.replace(/\S/g, "•") : value,
        inlineStylesheet: true,
        inlineImages: false,
        collectFonts: false,
        recordCanvas: false,
        recordCrossOriginIframes: false,
        keepIframeSrcFn: () => false,
        slimDOMOptions: "all",
        sampling: { mousemove: 100, scroll: 100, input: "last", media: 1000 },
        errorHandler: () => { queueMicrotask(() => fail(new Error("L’enregistrement DOM a été interrompu."))); return true; },
      });
      if (failed || !stopRecording || !snapshot) throw failed ?? new Error("La page est trop volumineuse ou incompatible avec ce prototype.");
      stopWatching = watchUrlChanges(() => { if (!closed) record.addCustomEvent("devver-route", {index: ++routes}); });
      options.signal.addEventListener("abort", discard, {once: true});
      document.addEventListener("visibilitychange", onVisibility);
      window.addEventListener("pagehide", onPageHide);
      timer = setTimeout(() => autoStop("duration"), Math.max(0, options.maxDurationMs - (performance.now() - started)));
      return { stop: finish, discard };
    } catch (error) { discard(); throw error; }
  },
};
globalThis.__DEVVER_DOM_RECORDER__ = recorder;
