import type { PageRegion } from "../capture/types";

interface Selection {
  region: PageRegion;
  close: () => void;
}

/** Selects only within the tested page's viewport. No screen/window chooser. */
export function selectPageRegion(host: HTMLElement, signal: AbortSignal, cancelCapture: () => void): Promise<Selection> {
  return new Promise((resolve, reject) => {
    const root = document.createElement("div");
    root.className = "devver-page-selection";
    root.setAttribute("data-devver-capture-ui", "");
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "Sélectionner une zone de la page");
    root.tabIndex = -1;
    root.innerHTML = `<div class="devver-selection-controls" data-selection-controls>
      <strong>Faites glisser pour sélectionner une zone</strong>
      <span data-selection-size>Seule cette page sera capturée.</span>
      <div><button type="button" data-selection="visible">Zone visible entière</button>
      <button type="button" data-selection="use" disabled>Capturer la sélection</button>
      <button type="button" data-selection="cancel">Annuler</button></div>
    </div><div class="devver-selection-rectangle" hidden></div>`;
    const rectangle = root.querySelector<HTMLElement>(".devver-selection-rectangle")!;
    const use = root.querySelector<HTMLButtonElement>('[data-selection="use"]')!;
    const note = root.querySelector<HTMLElement>("[data-selection-size]")!;
    const previousSelectionState = host.getAttribute("data-devver-selecting");
    const previousFocus = host.shadowRoot?.activeElement;
    let start: { x: number; y: number } | undefined;
    let activePointer: number | undefined;
    let region: PageRegion | undefined;
    let selected = false;
    let closed = false;
    let frame = 0;
    const releasePointer = (): void => {
      start = undefined;
      const pointer = activePointer;
      activePointer = undefined;
      if (pointer !== undefined && root.hasPointerCapture(pointer)) root.releasePointerCapture(pointer);
    };
    const draw = (): void => {
      if (!region) return;
      rectangle.hidden = false;
      Object.assign(rectangle.style, { left: `${region.x}px`, top: `${region.y}px`, width: `${region.width}px`, height: `${region.height}px` });
      note.textContent = `${Math.round(region.width)} × ${Math.round(region.height)} px`;
      use.disabled = region.width < 8 || region.height < 8;
    };
    const close = (): void => {
      if (closed) return;
      closed = true;
      releasePointer();
      cancelAnimationFrame(frame);
      signal.removeEventListener("abort", cancel);
      window.removeEventListener("resize", cancelCapture);
      root.remove();
      if (previousSelectionState === null) host.removeAttribute("data-devver-selecting");
      else host.setAttribute("data-devver-selecting", previousSelectionState);
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
    const cancel = (): void => {
      close();
      if (!selected) reject(new DOMException("Capture annulée", "AbortError"));
    };
    const choose = (chosen: PageRegion): void => {
      if (selected || closed) return;
      selected = true;
      releasePointer();
      cancelAnimationFrame(frame);
      frame = 0;
      root.querySelector("strong")!.textContent = "Capture de la page en cours…";
      root.querySelectorAll<HTMLButtonElement>("button").forEach((button) => {
        if (button.dataset.selection !== "cancel") button.disabled = true;
      });
      resolve({ region: chosen, close });
    };
    root.addEventListener("click", (event) => {
      const action = (event.target as Element).closest<HTMLElement>("[data-selection]")?.dataset.selection;
      if (action === "cancel") cancelCapture();
      if (action === "visible") choose({ x: 0, y: 0, width: innerWidth, height: innerHeight });
      if (action === "use" && region && !use.disabled) choose(region);
    });
    const point = (event: PointerEvent): { x: number; y: number } => ({
      x: Math.max(0, Math.min(innerWidth, event.clientX)),
      y: Math.max(0, Math.min(innerHeight, event.clientY)),
    });
    const move = (event: PointerEvent): void => {
      if (!start || selected) return;
      const end = point(event);
      region = { x: Math.min(start.x, end.x), y: Math.min(start.y, end.y), width: Math.abs(start.x - end.x), height: Math.abs(start.y - end.y) };
    };
    root.onpointerdown = (event) => {
      if (closed || selected || start || !event.isPrimary || event.button !== 0 || (event.target as Element).closest("[data-selection-controls]")) return;
      event.preventDefault();
      start = point(event);
      activePointer = event.pointerId;
      region = undefined;
      rectangle.hidden = true;
      use.disabled = true;
      if (event.isTrusted) root.setPointerCapture(event.pointerId);
    };
    root.onpointermove = (event) => {
      if (!start || selected || event.pointerId !== activePointer) return;
      move(event);
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; draw(); });
    };
    root.onpointerup = (event) => {
      if (!start || selected || event.pointerId !== activePointer) return;
      move(event);
      releasePointer();
      cancelAnimationFrame(frame);
      frame = 0;
      draw();
    };
    const cancelPointer = (event: PointerEvent): void => {
      if (event.pointerId !== activePointer) return;
      releasePointer();
      region = undefined;
      cancelAnimationFrame(frame);
      frame = 0;
      rectangle.hidden = true;
      use.disabled = true;
      note.textContent = "Faites glisser pour sélectionner une zone.";
    };
    root.onpointercancel = cancelPointer;
    root.onlostpointercapture = cancelPointer;
    root.addEventListener("wheel", (event) => event.preventDefault(), { passive: false });
    root.addEventListener("keydown", (event) => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); cancelCapture(); }
      if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key) && event.target === root) event.preventDefault();
      if (event.key === "Tab") {
        const buttons = [...root.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
        const active = host.shadowRoot?.activeElement;
        if (event.shiftKey && (active === buttons[0] || active === root)) { event.preventDefault(); buttons.at(-1)?.focus(); }
        else if (!event.shiftKey && active === buttons.at(-1)) { event.preventDefault(); buttons[0]?.focus(); }
      }
    });
    if (signal.aborted) { cancel(); return; }
    signal.addEventListener("abort", cancel, { once: true });
    window.addEventListener("resize", cancelCapture, { once: true });
    host.setAttribute("data-devver-selecting", "");
    host.shadowRoot!.append(root);
    root.focus();
  });
}
