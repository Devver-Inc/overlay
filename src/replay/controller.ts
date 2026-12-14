import { loadRecorder, mountReplay } from "./modules";
import { replaySummary } from "./summary";
import { REPLAY_MAX_BYTES, REPLAY_MAX_DURATION, type RecorderSession, type ReplayConfig, type ReplayDraft, type ReplayRecordingOptions } from "./types";

export class ReplayController {
  private config: ReplayConfig = { enabled: false };
  private abort: AbortController | undefined;
  private session: RecorderSession | undefined;
  private draft: ReplayDraft | undefined;
  private panel: HTMLElement | undefined;
  private indicator: HTMLElement | undefined;
  private closePlayer = (): void => {};
  private returnFocus: HTMLElement | undefined;
  private tick: ReturnType<typeof setInterval> | undefined;
  private state: "idle" | "loading" | "recording" | "processing" = "idle";
  private error = "";

  private readonly host: HTMLElement;
  private readonly beforeStart: () => void;
  private readonly changed: () => void;
  private readonly attach: (draft: ReplayDraft) => void;
  constructor(host: HTMLElement, beforeStart: () => void, changed: () => void, attach: (draft: ReplayDraft) => void) {
    this.host = host; this.beforeStart = beforeStart; this.changed = changed; this.attach = attach;
  }
  public get enabled(): boolean { return this.config.enabled; }
  public get visible(): boolean { return Boolean(this.panel?.isConnected); }
  public get busy(): boolean { return this.state !== "idle"; }
  public get recording(): boolean { return this.state === "recording"; }
  public getDraft(): ReplayDraft | undefined { return !this.busy && this.draft ? {...this.draft} : undefined; }

  public consumeDraft(draft: ReplayDraft): void {
    if (!this.busy && this.draft?.blob === draft.blob) {
      this.draft = undefined;
      this.close(); this.changed();
    }
  }

  public configure(config: ReplayConfig): void {
    if (config.blockSelector) document.querySelector(config.blockSelector);
    this.clear();
    this.config = {...config, maxDurationMs: this.limit(config.maxDurationMs, REPLAY_MAX_DURATION, 100), maxBytes: this.limit(config.maxBytes, REPLAY_MAX_BYTES, 1024)};
    this.changed();
  }

  private limit(value: number | undefined, max: number, min: number): number {
    return typeof value === "number" && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : max;
  }

  public clear(): void {
    this.abort?.abort(); this.abort = undefined;
    this.session?.discard(); this.session = undefined;
    this.draft = undefined;
    this.error = "";
    this.state = "idle";
    this.removeIndicator();
    this.close();
    this.changed();
  }

  public close(): void {
    const hadPanel = Boolean(this.panel);
    const returnFocus = this.returnFocus; this.returnFocus = undefined;
    this.closePlayer(); this.closePlayer = () => {};
    this.panel?.remove(); this.panel = undefined;
    if (hadPanel && !this.busy) {
      if (returnFocus?.isConnected) returnFocus.focus();
      else this.host.shadowRoot?.querySelector<HTMLButtonElement>('[aria-label="Enregistrer une interaction"]')?.focus();
    }
  }

  private removeIndicator(): void {
    clearInterval(this.tick); this.tick = undefined;
    this.indicator?.remove(); this.indicator = undefined;
  }

  public async start(options?: ReplayRecordingOptions): Promise<void> {
    if (!this.enabled || this.busy) return;
    if (options === undefined) { this.open(true); return; }
    if (typeof options?.maskTexts !== "boolean") throw new Error("Choisissez si les textes doivent être masqués avant d’enregistrer.");
    const maskTexts = options.maskTexts;
    this.beforeStart(); this.close();
    this.error = "";
    this.state = "loading";
    const controller = new AbortController(); this.abort = controller;
    this.showIndicator("Chargement du moteur…");
    this.changed();
    try {
      const module = await loadRecorder(this.config.recorderUrl);
      if (controller.signal.aborted || this.abort !== controller) return;
      const session = module.start({
        host: this.host, signal: controller.signal, maskTexts,
        maxDurationMs: this.config.maxDurationMs!, maxBytes: this.config.maxBytes!, blockSelector: this.config.blockSelector,
        onStop: draft => {
          if (controller.signal.aborted || this.abort !== controller) return;
          this.session = undefined; this.abort = undefined;
          this.draft = draft; this.state = "idle";
          this.removeIndicator(); this.changed(); this.open();
        },
        onError: error => {
          if (controller.signal.aborted || this.abort !== controller) return;
          this.session = undefined; this.abort = undefined; this.state = "idle";
          this.error = error.message;
          this.removeIndicator(); this.changed(); this.open();
        },
      });
      if (controller.signal.aborted) { session.discard(); return; }
      this.session = session;
      this.state = "recording";
      const started = performance.now();
      this.showIndicator("Enregistrement en cours · 0 s");
      this.tick = setInterval(() => {
        if (this.indicator) this.indicator.querySelector("[role=status]")!.textContent = `Enregistrement en cours · ${Math.floor((performance.now() - started) / 1000)} / ${Math.ceil(this.config.maxDurationMs! / 1000)} s`;
      }, 250);
      this.changed();
    } catch (error) {
      if (controller.signal.aborted || this.abort !== controller) return;
      this.abort = undefined; this.state = "idle";
      this.error = error instanceof Error ? error.message : "Impossible de démarrer l’enregistrement.";
      this.removeIndicator(); this.changed(); this.open();
      throw error;
    }
  }

  public async stop(): Promise<ReplayDraft | undefined> {
    if (this.state === "loading") {
      this.abort?.abort(); this.abort = undefined; this.state = "idle";
      this.removeIndicator(); this.changed(); this.open(); return;
    }
    if (!this.session || this.state !== "recording") return this.getDraft();
    this.state = "processing";
    this.showIndicator("Préparation du replay…"); this.changed();
    try { return await this.session.stop(); } catch { return undefined; }
  }

  private showIndicator(text: string): void {
    this.indicator?.remove();
    const indicator = document.createElement("div");
    indicator.className = "devver-replay-indicator";
    const status = document.createElement("span"); status.setAttribute("role", "status"); status.textContent = text;
    const stop = document.createElement("button"); stop.type = "button"; stop.textContent = this.state === "loading" ? "Annuler" : "Arrêter";
    stop.disabled = this.state === "processing";
    stop.onclick = () => { void this.stop(); };
    indicator.append(status, stop);
    this.host.shadowRoot!.append(indicator); this.indicator = indicator;
  }

  public open(preflight = false): void {
    if (!this.enabled || this.busy) return;
    this.close();
    const choosing = preflight || !this.draft;
    const panel = document.createElement("div");
    panel.className = "devver-replay-dialog";
    panel.dataset.replayStep = choosing ? "options" : "review";
    panel.setAttribute("role", "dialog"); panel.setAttribute("aria-modal", "true"); panel.setAttribute("aria-label", "Enregistrer une interaction");
    panel.tabIndex = -1;
    panel.innerHTML = `<section><header><h2>Enregistrer une interaction</h2><button type="button" data-replay-close aria-label="Fermer le replay">×</button></header><p data-replay-note></p><div data-replay-options><label class="devver-replay-choice"><input type="checkbox" data-replay-mask-texts aria-describedby="devver-replay-protection">Masquer les textes et les saisies</label><p data-replay-warning role="note">Aucun masquage : les textes, les valeurs saisies (y compris les mots de passe) et les zones signalées comme privées seront enregistrés. Vérifiez les informations présentes avant d’enregistrer.</p><p id="devver-replay-protection">Si le masquage est activé, les textes et les saisies seront masqués et les zones signalées comme privées seront exclues.</p></div><p role="status" data-replay-error></p><div data-replay-view><p role="status" data-replay-player-status></p></div><footer><button type="button" data-replay-back>Retour au replay</button><button type="button" data-replay-discard>Supprimer le replay</button><button type="button" data-replay-start>Enregistrer</button><button type="button" data-replay-attach>Joindre à un commentaire</button></footer></section>`;
    const note = panel.querySelector<HTMLElement>("[data-replay-note]")!;
    note.textContent = choosing ? `Choisissez le masquage, puis reproduisez le problème sur cette page. ${Math.ceil(this.config.maxDurationMs! / 1000)} s maximum.` : replaySummary(this.draft!);
    const attach = panel.querySelector<HTMLButtonElement>("[data-replay-attach]")!;
    attach.hidden = choosing;
    attach.onclick = () => { const draft = this.getDraft(); if (draft) { this.close(); this.attach(draft); } };
    const options = panel.querySelector<HTMLElement>("[data-replay-options]")!;
    options.hidden = !choosing;
    const maskTexts = panel.querySelector<HTMLInputElement>("[data-replay-mask-texts]")!;
    maskTexts.disabled = !choosing;
    const warning = panel.querySelector<HTMLElement>("[data-replay-warning]")!;
    maskTexts.onchange = () => { warning.hidden = maskTexts.checked; };
    const back = panel.querySelector<HTMLButtonElement>("[data-replay-back]")!;
    back.hidden = !choosing || !this.draft;
    back.onclick = () => this.open();
    panel.querySelector<HTMLElement>("[data-replay-error]")!.textContent = this.error;
    const discard = panel.querySelector<HTMLButtonElement>("[data-replay-discard]")!;
    discard.hidden = choosing || !this.draft;
    discard.onclick = () => { this.draft = undefined; this.error = ""; this.open(); };
    panel.querySelector<HTMLButtonElement>("[data-replay-start]")!.textContent = choosing ? "Enregistrer" : "Nouvel enregistrement";
    panel.querySelector<HTMLButtonElement>("[data-replay-start]")!.onclick = () => {
      if (choosing) void this.start({maskTexts: maskTexts.checked}).catch(() => {});
      else this.open(true);
    };
    const view = panel.querySelector<HTMLElement>("[data-replay-view]")!;
    view.hidden = choosing;
    this.mountPanel(panel, choosing ? undefined : this.draft);
  }

  public showAttachment(draft: ReplayDraft, returnFocus?: HTMLElement): void {
    if (!this.enabled || this.busy) return;
    this.close();
    const panel = document.createElement("div");
    panel.className = "devver-replay-dialog";
    panel.setAttribute("role", "dialog"); panel.setAttribute("aria-modal", "true"); panel.setAttribute("aria-label", "Replay du commentaire");
    panel.tabIndex = -1;
    panel.innerHTML = `<section><header><h2>Replay du commentaire</h2><button type="button" data-replay-close aria-label="Fermer le replay">×</button></header><p data-replay-note></p><div data-replay-view><p role="status" data-replay-player-status></p></div></section>`;
    panel.querySelector<HTMLElement>("[data-replay-note]")!.textContent = replaySummary(draft);
    this.returnFocus = returnFocus;
    this.mountPanel(panel, draft);
  }

  private mountPanel(panel: HTMLElement, draft?: ReplayDraft): void {
    panel.querySelector<HTMLButtonElement>("[data-replay-close]")!.onclick = () => this.close();
    panel.addEventListener("devver-replay-close", () => this.close());
    panel.addEventListener("keydown", event => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); this.close(); }
      if (event.key === "Tab") {
        const buttons = [...panel.querySelectorAll<HTMLElement>("button,input:not(:disabled),iframe")].filter(item => !item.closest("[hidden]"));
        const active = this.host.shadowRoot?.activeElement;
        if (event.shiftKey && (active === buttons[0] || active === panel)) { event.preventDefault(); buttons.at(-1)?.focus(); }
        else if (!event.shiftKey && active === buttons.at(-1)) { event.preventDefault(); buttons[0]?.focus(); }
      }
    });
    this.host.shadowRoot!.append(panel); this.panel = panel;
    if (draft) this.closePlayer = mountReplay(panel.querySelector<HTMLElement>("[data-replay-view]")!, draft, this.config.playerUrl);
    panel.focus();
  }
}
