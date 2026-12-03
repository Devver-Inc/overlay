import { encodeScreenshot, type ScreenshotDraft } from "../services/screenshotService";
import { blurBounds, blurCornerRadius, blurRegion, type BlurArea } from "../utils/blur";

const MAX_UNDO_CACHE_BYTES = 16 * 1024 * 1024;

/** Strong blur is flattened into pixels before the image can be attached. */
export function reviewScreenshot(container: ShadowRoot | HTMLElement, source: HTMLCanvasElement, signal: AbortSignal, progress?: { current: number; total: number }): Promise<ScreenshotDraft | undefined> {
  return new Promise((resolve) => {
    const previousFocus = document.activeElement?.shadowRoot?.activeElement ?? document.activeElement;
    const root = document.createElement("div");
    root.className = "devver-capture-review";
    root.dataset.blurActive = "false";
    root.innerHTML = `<section role="dialog" aria-modal="true" aria-label="Vérifier l’image" tabindex="-1">
      <h2>Vérifier l’image</h2>
      <p>Vérifiez l’image. Activez « Flouter », puis faites glisser sur l’image pour flouter fortement une zone.</p>
      <div class="devver-capture-canvas"></div>
      <div class="devver-capture-actions devver-capture-history">
        <button type="button" data-action="blur" aria-pressed="false" title="Activer le mode floutage">Flouter</button>
        <button type="button" data-action="undo" aria-label="Annuler le floutage" title="Annuler" disabled><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10h10a7 7 0 0 1 0 14" transform="translate(0 -5)"/><path d="m7 1-4 4 4 4"/></svg></button>
        <button type="button" data-action="redo" aria-label="Rétablir le floutage" title="Rétablir" disabled><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 5H11a7 7 0 0 0 0 14"/><path d="m17 1 4 4-4 4"/></svg></button>
      </div>
      <p role="status" data-status></p>
      <div class="devver-capture-actions"><button type="button" data-action="cancel">Annuler</button><button type="button" data-action="use">Utiliser cette image</button></div>
    </section>`;
    const dialog = root.querySelector<HTMLElement>("section")!;
    if (progress && progress.total > 1) {
      const title = `Vérifier l’image ${progress.current} sur ${progress.total}`;
      dialog.setAttribute("aria-label", title);
      root.querySelector("h2")!.textContent = title;
      const note = document.createElement("p");
      note.textContent = "Annuler interrompt l’ajout des images restantes. Les images déjà validées sont conservées.";
      root.querySelector(".devver-capture-canvas")!.before(note);
    }
    const canvas = document.createElement("canvas");
    canvas.width = source.width;
    canvas.height = source.height;
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "Aperçu de la capture et des zones floutées");
    root.querySelector(".devver-capture-canvas")!.append(canvas);
    const context = canvas.getContext("2d")!;
    const committed = document.createElement("canvas");
    committed.width = canvas.width;
    committed.height = canvas.height;
    const committedContext = committed.getContext("2d")!;
    type Mask = BlurArea;
    const masks: Mask[] = [];
    const undone: Mask[] = [];
    const before = new Map<Mask, ImageData>();
    let cachedBytes = 0;
    let start: { x: number; y: number } | undefined;
    let activePointer: number | undefined;
    let blurActive = false;
    let complete = false;
    let encoding = false;
    let previewFrame = 0;
    let preview: Mask | undefined;
    const updateHistory = (): void => {
      root.querySelector<HTMLButtonElement>('[data-action="undo"]')!.disabled = encoding || masks.length === 0;
      root.querySelector<HTMLButtonElement>('[data-action="redo"]')!.disabled = encoding || undone.length === 0;
    };
    const discardBefore = (mask: Mask): void => {
      const image = before.get(mask);
      if (image) { cachedBytes -= image.data.byteLength; before.delete(mask); }
    };
    const applyMask = (mask: Mask): void => {
      if (!before.has(mask)) {
        const bytes = mask.width * mask.height * 4;
        if (bytes <= MAX_UNDO_CACHE_BYTES) {
          while (cachedBytes + bytes > MAX_UNDO_CACHE_BYTES) discardBefore(before.keys().next().value!);
          const image = committedContext.getImageData(mask.x, mask.y, mask.width, mask.height);
          before.set(mask, image);
          cachedBytes += image.data.byteLength;
        }
      }
      blurRegion(committedContext, mask);
    };
    const drawSelection = (): void => {
      context.drawImage(committed, 0, 0);
      if (!preview) return;
      context.beginPath();
      context.roundRect(preview.x, preview.y, preview.width, preview.height, blurCornerRadius(preview));
      context.fillStyle = "rgba(80, 120, 255, .2)";
      context.fill();
      context.strokeStyle = "#83a2ff";
      context.lineWidth = 3;
      context.stroke();
    };
    const cancelSelection = (): void => {
      start = undefined;
      preview = undefined;
      cancelAnimationFrame(previewFrame);
      previewFrame = 0;
      const pointer = activePointer;
      activePointer = undefined;
      if (pointer !== undefined && canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer);
      if (!complete) drawSelection();
    };
    const finish = (draft?: ScreenshotDraft): void => {
      if (complete) return;
      complete = true;
      cancelSelection();
      signal.removeEventListener("abort", abort);
      root.remove();
      before.clear();
      masks.length = undone.length = 0;
      source.width = source.height = canvas.width = canvas.height = committed.width = committed.height = 0;
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
      resolve(draft);
    };
    const abort = (): void => finish();
    const point = (event: PointerEvent): { x: number; y: number } => {
      const rect = canvas.getBoundingClientRect();
      return { x: Math.max(0, Math.min(canvas.width, (event.clientX - rect.left) / rect.width * canvas.width)), y: Math.max(0, Math.min(canvas.height, (event.clientY - rect.top) / rect.height * canvas.height)) };
    };
    const rectangle = (end: { x: number; y: number }): Mask => ({ x: Math.min(start!.x, end.x), y: Math.min(start!.y, end.y), width: Math.abs(start!.x - end.x), height: Math.abs(start!.y - end.y) });
    canvas.onpointerdown = (event) => {
      if (!blurActive || encoding || complete || start || event.button !== 0 || !event.isPrimary) return;
      start = point(event);
      activePointer = event.pointerId;
      if (event.isTrusted) canvas.setPointerCapture(event.pointerId);
    };
    canvas.onpointermove = (event) => {
      if (!start || encoding || event.pointerId !== activePointer) return;
      preview = rectangle(point(event));
      // Only draw the selection while dragging; apply the costly blur once,
      // when the rectangle is committed.
      if (!previewFrame) previewFrame = requestAnimationFrame(() => { previewFrame = 0; drawSelection(); });
    };
    canvas.onpointerup = (event) => {
      if (!start || encoding || event.pointerId !== activePointer) return;
      const mask = blurBounds(committed, rectangle(point(event)));
      if (mask.width > 1 && mask.height > 1) {
        for (const item of undone) discardBefore(item);
        undone.length = 0;
        applyMask(mask);
        masks.push(mask);
      }
      cancelSelection();
      updateHistory();
    };
    canvas.onpointercancel = (event) => { if (event.pointerId === activePointer) cancelSelection(); };
    canvas.onlostpointercapture = (event) => { if (event.pointerId === activePointer) cancelSelection(); };
    root.addEventListener("click", async (event) => {
      const action = (event.target as Element).closest<HTMLElement>("[data-action]")?.dataset.action;
      if (!action) return;
      if (action === "cancel") { finish(); return; }
      if (encoding) return;
      cancelSelection();
      if (action === "blur") {
        blurActive = !blurActive;
        root.dataset.blurActive = String(blurActive);
        const button = root.querySelector<HTMLButtonElement>('[data-action="blur"]')!;
        button.setAttribute("aria-pressed", String(blurActive));
        button.title = blurActive ? "Désactiver le mode floutage" : "Activer le mode floutage";
        return;
      }
      if (action === "undo" && masks.length) {
        const mask = masks.pop()!;
        const previous = before.get(mask);
        if (previous) committedContext.putImageData(previous, mask.x, mask.y);
        else {
          // Old patches can be evicted without limiting undo history.
          committedContext.drawImage(source, 0, 0);
          for (const item of masks) blurRegion(committedContext, item);
        }
        undone.push(mask);
      }
      if (action === "redo" && undone.length) {
        const mask = undone.pop()!;
        applyMask(mask);
        masks.push(mask);
      }
      drawSelection();
      updateHistory();
      if (action === "use") {
        encoding = true;
        root.querySelectorAll<HTMLButtonElement>("button").forEach((button) => { if (button.dataset.action !== "cancel") button.disabled = true; });
        try {
          const draft = await encodeScreenshot(committed);
          if (!complete) finish(draft);
        } catch (error) {
          if (complete) return;
          root.querySelector<HTMLElement>("[data-status]")!.textContent = error instanceof Error ? error.message : "Impossible de préparer l’image.";
          encoding = false;
          root.querySelectorAll<HTMLButtonElement>("button").forEach((button) => { button.disabled = false; });
          updateHistory();
        }
      }
    });
    root.addEventListener("keydown", (event) => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); finish(); }
      if ((event.ctrlKey || event.metaKey) && ["z", "y"].includes(event.key.toLowerCase())) {
        event.preventDefault(); event.stopPropagation();
        const redo = event.key.toLowerCase() === "y" || event.shiftKey;
        root.querySelector<HTMLButtonElement>(redo ? '[data-action="redo"]' : '[data-action="undo"]')!.click();
      }
      if (event.key === "Tab") {
        const focusable = [...root.querySelectorAll<HTMLElement>("button:not(:disabled)")].filter((element) => element.getClientRects().length);
        const current = container instanceof ShadowRoot ? container.activeElement : document.activeElement;
        if (event.shiftKey && (current === focusable[0] || current === dialog)) { event.preventDefault(); focusable.at(-1)?.focus(); }
        else if (!event.shiftKey && current === focusable.at(-1)) { event.preventDefault(); focusable[0]?.focus(); }
      }
    });
    if (signal.aborted) { finish(); return; }
    signal.addEventListener("abort", abort, { once: true });
    container.append(root);
    committedContext.drawImage(source, 0, 0);
    drawSelection();
    updateHistory();
    dialog.focus();
  });
}
