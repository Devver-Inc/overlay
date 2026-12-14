/**
 * Comment Editor - UI for creating new comments
 */

import { decodeScreenshot, importScreenshot, MAX_SCREENSHOTS_PER_COMMENT, type ScreenshotAttachment } from "../services/screenshotService";
import { capturePage } from "../capture/capturePage";
import { reviewScreenshot } from "./screenshotReview";
import { ScreenshotPreview } from "./screenshotPreview";
import type { ReplayDraft } from "../replay/types";
import { replaySummary } from "../replay/summary";
import { ReplayAttachmentSaveError } from "../replay/store";

type SubmitHandler = (text: string, guestEmail?: string, screenshots?: readonly ScreenshotAttachment[], replay?: ReplayDraft) => void | Promise<void>;
type CancelHandler = () => void;
type ChangeAuthorHandler = () => void;

interface CommentEditorOptions {
  x: number;
  y: number;
  authorName: string;
  lockAuthor?: boolean;
  requireEmail?: boolean;
  screenshots?: boolean;
  captureHost?: HTMLElement;
  rendererUrl?: string;
  replay?: {
    initial?: ReplayDraft;
    getDraft: () => ReplayDraft | undefined;
    onRecord: () => void;
    onRead: (draft: ReplayDraft, returnFocus: HTMLElement) => void;
  };
  onSubmit: SubmitHandler;
  onCancel: CancelHandler;
  onChangeAuthor: ChangeAuthorHandler;
}

/**
 * Escape HTML for safe display
 */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * CommentEditor manages the comment input form
 */
export class CommentEditor {
  private editor: HTMLElement | null = null;
  private readonly container: HTMLElement | ShadowRoot;
  private frame = 0;
  private captureAbort: AbortController | undefined;
  private screenshots: ScreenshotAttachment[] = [];
  private replay: ReplayDraft | undefined;
  private refreshReplay = (): void => {};
  private readonly thumbnails = new Map<string, { blob: Blob; preview: ScreenshotPreview }>();
  private nextImageId = 0;
  private stopPositioning = (): void => {};

  constructor(container: HTMLElement | ShadowRoot) {
    this.container = container;
  }

  /**
   * Open the editor at specified position
   */
  public open(options: CommentEditorOptions): void {
    this.close();
    this.replay = options.replay?.initial;

    const editor = document.createElement("div");
    editor.className = "devver-comment-editor";
    editor.style.left = `${options.x}px`;
    editor.style.top = `${options.y}px`;

    const emailField = options.requireEmail
      ? `<input
           type="email"
           name="guestEmail"
           class="devver-comment-editor-email"
           placeholder="Votre adresse email"
           required
         />`
      : "";

    editor.innerHTML = `
      <div class="devver-comment-editor-header">
        <span>Nouveau commentaire</span>
        <button type="button" class="devver-comment-editor-close" aria-label="Fermer">×</button>
      </div>
      <form class="devver-comment-editor-form">
        <div class="devver-comment-editor-author">
          <span class="devver-comment-editor-author-label">Publié par</span>
          <button
            type="button"
            class="devver-comment-editor-change-author"
            ${options.lockAuthor ? 'disabled title="Nom issu de votre compte Devver"' : ""}
          >
            <span class="devver-comment-editor-author-name">${escapeHtml(options.authorName)}</span>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
          </button>
        </div>
        ${emailField}
        <textarea name="comment" placeholder="Écrivez votre commentaire..." required></textarea>
        ${options.screenshots ? `<div class="devver-capture-controls">
          <button type="button" data-capture="take">Capturer une zone de cette page</button>
          <button type="button" data-capture="import">Importer des images</button>
          <input type="file" data-capture="file" accept="image/png,image/jpeg,image/webp" aria-label="Images à importer" multiple hidden>
          <p data-capture-count>0/${MAX_SCREENSHOTS_PER_COMMENT} images</p>
          <div class="devver-capture-thumbnail" aria-label="Images du commentaire" hidden></div>
          <p role="status" data-capture-status></p>
        </div>` : ""}
        ${options.replay ? `<section class="devver-comment-replay" aria-label="Replay du commentaire">
          <p data-comment-replay-summary></p>
          <button type="button" data-comment-replay="attach">Joindre le replay enregistré</button>
          <button type="button" data-comment-replay="record">Enregistrer une interaction</button>
          <button type="button" data-comment-replay="read">Lire le replay</button>
          <button type="button" data-comment-replay="remove">Retirer le replay</button>
        </section>` : ""}
        <p role="status" data-submit-status hidden></p>
        <div class="devver-comment-editor-actions">
          <button type="button" class="devver-comment-editor-cancel">Annuler</button>
          <button type="submit" class="devver-comment-editor-submit">Publier</button>
        </div>
      </form>
    `;

    const closeBtn = editor.querySelector(".devver-comment-editor-close");
    const cancelBtn = editor.querySelector(".devver-comment-editor-cancel");
    const changeAuthorBtn = editor.querySelector(".devver-comment-editor-change-author");
    const form = editor.querySelector("form");
    const textarea = editor.querySelector("textarea");
    const emailInput = editor.querySelector<HTMLInputElement>(".devver-comment-editor-email");
    const submitStatus = editor.querySelector<HTMLElement>("[data-submit-status]")!;
    let submitting = false;
    let committed = false;
    const position = (): void => {
      const { width, height } = editor.getBoundingClientRect();
      editor.style.left = `${Math.max(12, Math.min(options.x - width / 2, innerWidth - width - 12))}px`;
      const above = options.y - height - 16;
      editor.style.top = `${Math.max(12, Math.min(above >= 12 ? above : options.y + 16, innerHeight - height - 12))}px`;
    };
    const status = editor.querySelector<HTMLElement>("[data-capture-status]");
    const imageSummary = (): string => {
      const count = this.screenshots.length;
      return count ? `${count} ${count === 1 ? "image jointe" : "images jointes"} au commentaire.` : "";
    };
    const refreshCapture = (): void => {
      const busy = Boolean(this.captureAbort) || submitting;
      editor.querySelectorAll<HTMLButtonElement | HTMLInputElement>("button[data-capture], input[data-capture], button[type=submit]").forEach((control) => {
        const addsImage = ["take", "import", "file"].includes(control.dataset.capture ?? "");
        control.disabled = busy || (addsImage && this.screenshots.length >= MAX_SCREENSHOTS_PER_COMMENT);
      });
      const thumbnail = editor.querySelector<HTMLElement>(".devver-capture-thumbnail");
      if (thumbnail) thumbnail.hidden = this.screenshots.length === 0;
      const count = editor.querySelector<HTMLElement>("[data-capture-count]");
      if (count) count.textContent = `${this.screenshots.length}/${MAX_SCREENSHOTS_PER_COMMENT} images`;
      this.refreshReplay();
      position();
    };
    this.refreshReplay = (): void => {
      if (!options.replay) return;
      const available = options.replay.getDraft();
      const attached = this.replay;
      const summary = editor.querySelector<HTMLElement>("[data-comment-replay-summary]")!;
      summary.textContent = attached ? `Replay joint · ${replaySummary(attached)}` : "";
      const attach = editor.querySelector<HTMLButtonElement>('[data-comment-replay="attach"]')!;
      attach.hidden = !available || available.blob === attached?.blob;
      attach.textContent = attached ? "Remplacer par le replay enregistré" : "Joindre le replay enregistré";
      editor.querySelector<HTMLButtonElement>('[data-comment-replay="record"]')!.hidden = Boolean(attached || available);
      for (const action of ["read", "remove"]) editor.querySelector<HTMLButtonElement>(`[data-comment-replay="${action}"]`)!.hidden = !attached;
      editor.querySelectorAll<HTMLButtonElement>("[data-comment-replay]").forEach(button => { button.disabled = Boolean(this.captureAbort) || submitting; });
      position();
    };
    editor.querySelector(".devver-comment-replay")?.addEventListener("click", event => {
      if (submitting || this.captureAbort || !options.replay) return;
      const button = (event.target as Element).closest<HTMLButtonElement>("button[data-comment-replay]");
      if (!button) return;
      const action = button.dataset.commentReplay;
      if (action === "attach") this.setReplay(options.replay.getDraft());
      if (action === "record") options.replay.onRecord();
      if (action === "read" && this.replay) options.replay.onRead(this.replay, button);
      if (action === "remove") this.setReplay(undefined);
    });
    const showDraft = (): void => {
      for (const [id, thumbnail] of this.thumbnails) {
        if (this.screenshots.find((image) => image.id === id)?.blob !== thumbnail.blob) {
          thumbnail.preview.dispose();
          this.thumbnails.delete(id);
        }
      }
      const gallery = editor.querySelector<HTMLElement>(".devver-capture-thumbnail");
      if (gallery) gallery.replaceChildren(...this.screenshots.map((screenshot, index) => {
        const label = `Image ${index + 1} vérifiée, associée au brouillon`;
        let thumbnail = this.thumbnails.get(screenshot.id);
        if (!thumbnail) {
          thumbnail = { blob: screenshot.blob, preview: new ScreenshotPreview(screenshot, label, 320) };
          this.thumbnails.set(screenshot.id, thumbnail);
        }
        thumbnail.preview.setLabel(label);
        const item = document.createElement("div");
        item.className = "devver-capture-item";
        item.dataset.imageId = screenshot.id;
        const actions = document.createElement("div");
        for (const [action, label] of [["review", "Vérifier"], ["remove", "Retirer"]]) {
          const button = document.createElement("button");
          button.type = "button";
          button.dataset.capture = action;
          button.textContent = label;
          button.setAttribute("aria-label", `${label} l’image ${index + 1}`);
          actions.append(button);
        }
        item.append(thumbnail.preview.element, actions);
        return item;
      }));
      refreshCapture();
    };
    const prepareCaptures = async (loads: (() => Promise<HTMLCanvasElement>)[], replaceId?: string): Promise<void> => {
      if (this.editor !== editor || submitting || this.captureAbort) return;
      const remaining = MAX_SCREENSHOTS_PER_COMMENT - this.screenshots.length;
      if (!replaceId && loads.length > remaining) {
        if (status) status.textContent = `Vous pouvez encore ajouter ${remaining} ${remaining === 1 ? "image" : "images"}, avec un maximum de ${MAX_SCREENSHOTS_PER_COMMENT} par commentaire.`;
        return;
      }
      const controller = new AbortController();
      this.captureAbort = controller;
      const errors = new Set<string>();
      refreshCapture();
      try {
        for (let index = 0; index < loads.length; index++) {
          if (controller.signal.aborted || this.editor !== editor) return;
          if (status) status.textContent = `Préparation de l’image ${index + 1} sur ${loads.length}…`;
          try {
            const source = await loads[index]();
            if (controller.signal.aborted) { source.width = source.height = 0; return; }
            const draft = await reviewScreenshot(this.container, source, controller.signal, { current: index + 1, total: loads.length });
            if (controller.signal.aborted || this.editor !== editor) return;
            // Cancel stops the remaining batch, retaining images already accepted.
            if (!draft) break;
            if (replaceId) {
              this.screenshots = this.screenshots.map((image) => image.id === replaceId ? { ...draft, id: replaceId } : image);
            } else {
              const id = typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `image-${Date.now()}-${++this.nextImageId}`;
              this.screenshots.push({ ...draft, id });
            }
            showDraft();
          } catch (error) {
            if (controller.signal.aborted || this.editor !== editor) return;
            if (error instanceof DOMException && error.name === "AbortError") break;
            errors.add(error instanceof Error ? error.message : "Impossible de préparer l’image.");
          }
        }
        if (status) status.textContent = [
          imageSummary(),
          ...errors,
        ].filter(Boolean).join(" ");
      } finally {
        if (this.captureAbort === controller) {
          this.captureAbort = undefined;
          if (this.editor === editor) {
            refreshCapture();
            if (replaceId) [...editor.querySelectorAll<HTMLElement>("[data-image-id]")]
              .find((item) => item.dataset.imageId === replaceId)?.querySelector<HTMLButtonElement>('[data-capture="review"]')?.focus();
          }
        }
      }
    };
    editor.querySelector('[data-capture="take"]')?.addEventListener("click", () => {
      void prepareCaptures([() => capturePage(options.captureHost!, this.captureAbort!.signal, options.rendererUrl)]);
    });
    const fileInput = editor.querySelector<HTMLInputElement>('[data-capture="file"]');
    editor.querySelector('[data-capture="import"]')?.addEventListener("click", () => fileInput?.click());
    fileInput?.addEventListener("change", () => {
      const files = [...(fileInput.files ?? [])];
      // Allow choosing the same file again after cancelling its preview.
      fileInput.value = "";
      if (files.length) void prepareCaptures(files.map((file) => () => importScreenshot(file)));
    });
    editor.querySelector(".devver-capture-thumbnail")?.addEventListener("click", (event) => {
      if (submitting || this.captureAbort) return;
      const button = (event.target as Element).closest<HTMLButtonElement>("button[data-capture]");
      const id = button?.closest<HTMLElement>("[data-image-id]")?.dataset.imageId;
      const image = this.screenshots.find((image) => image.id === id);
      if (!image) return;
      if (button?.dataset.capture === "review") void prepareCaptures([() => decodeScreenshot(image.blob)], image.id);
      if (button?.dataset.capture === "remove") {
        this.screenshots = this.screenshots.filter((item) => item.id !== image.id);
        if (status) status.textContent = imageSummary();
        showDraft();
        editor.querySelector<HTMLButtonElement>('[data-capture="import"]')?.focus();
      }
    });

    const handleCancel = (): void => {
      options.onCancel();
      this.close();
    };

    closeBtn?.addEventListener("click", handleCancel);
    cancelBtn?.addEventListener("click", handleCancel);

    changeAuthorBtn?.addEventListener("click", (e) => {
      e.preventDefault();
      if (options.lockAuthor) return;
      options.onChangeAuthor();
    });

    form?.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (this.editor !== editor || editor.hidden || this.captureAbort || submitting) return;
      if (!(textarea instanceof HTMLTextAreaElement)) return;
      const value = textarea.value.trim();
      if (!value) return;

      const guestEmail = emailInput?.value.trim() || undefined;
      submitting = true;
      textarea.readOnly = true;
      if (emailInput) emailInput.readOnly = true;
      (changeAuthorBtn as HTMLButtonElement).disabled = true;
      submitStatus.hidden = true;
      submitStatus.textContent = "";
      refreshCapture();

      // Disable form while submitting
      const submitBtn = editor.querySelector(".devver-comment-editor-submit") as HTMLButtonElement;
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "...";
      }

      try {
        await options.onSubmit(value, guestEmail, [...this.screenshots], this.replay ? {...this.replay} : undefined);
        if (this.editor === editor) this.close();
      } catch (error) {
        if (this.editor !== editor) return;
        console.warn("[DevverOverlay] Unable to submit comment", error);
        submitting = false;
        const partial = error instanceof ReplayAttachmentSaveError;
        if (partial) {
          committed = true;
          // Keep the displayed committed fields aligned with the sent snapshot,
          // even if host code changed their DOM values while the request ran.
          textarea.value = value;
          if (emailInput) emailInput.value = guestEmail ?? "";
        }
        textarea.readOnly = committed;
        if (emailInput) emailInput.readOnly = committed;
        (changeAuthorBtn as HTMLButtonElement).disabled = Boolean(options.lockAuthor) || committed;
        submitStatus.textContent = partial ? error.message : "Publication impossible. Votre brouillon est conservé. Réessayez.";
        submitStatus.hidden = false;
        refreshCapture();
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = partial ? "Réessayer l’ajout" : "Publier";
        }
      }
    });

    this.container.appendChild(editor);
    this.editor = editor;
    refreshCapture();
    window.addEventListener("resize", position);
    this.stopPositioning = () => window.removeEventListener("resize", position);

    // Auto-focus textarea
    this.frame = requestAnimationFrame(() => {
      (textarea as HTMLTextAreaElement)?.focus();
    });
  }

  /**
   * Update the displayed author name
   */
  public updateAuthorName(name: string): void {
    const nameEl = this.editor?.querySelector(".devver-comment-editor-author-name");
    if (nameEl) {
      nameEl.textContent = name;
    }
  }

  public setReplay(draft: ReplayDraft | undefined): void {
    if (!this.editor) return;
    this.replay = draft ? {...draft} : undefined;
    this.refreshReplay();
  }

  /** Preserve text and attachments while the tested page is being recorded. */
  public setSuspended(value: boolean): void {
    if (!this.editor) return;
    if (value) this.captureAbort?.abort();
    this.editor.hidden = value;
    if (!value) this.refreshReplay();
  }

  /**
   * Close and remove the editor
   */
  public close(): void {
    this.captureAbort?.abort();
    this.captureAbort = undefined;
    this.screenshots = [];
    this.replay = undefined;
    this.refreshReplay = () => {};
    for (const thumbnail of this.thumbnails.values()) thumbnail.preview.dispose();
    this.thumbnails.clear();
    this.stopPositioning();
    cancelAnimationFrame(this.frame);
    this.editor?.remove();
    this.editor = null;
  }

  /**
   * Check if editor is currently open
   */
  public isOpen(): boolean {
    return this.editor !== null;
  }
}
