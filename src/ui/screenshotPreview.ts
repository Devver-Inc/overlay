import { decodeScreenshotBitmap, type ScreenshotDraft } from "../services/screenshotService";

/** Small, reusable preview surface. It never creates a blob/data image URL. */
export class ScreenshotPreview {
  public readonly element = document.createElement("div");
  public readonly canvas = document.createElement("canvas");
  private disposed = false;

  constructor(draft: ScreenshotDraft, label: string, maxEdge: number) {
    this.element.className = "devver-screenshot-preview";
    this.element.setAttribute("aria-busy", "true");
    this.canvas.width = this.canvas.height = 0;
    this.canvas.setAttribute("role", "img");
    this.setLabel(label);
    this.element.append(this.canvas);
    void this.paint(draft, maxEdge);
  }

  public setLabel(label: string): void {
    this.canvas.setAttribute("aria-label", label);
  }

  private async paint(draft: ScreenshotDraft, maxEdge: number): Promise<void> {
    let bitmap: ImageBitmap | undefined;
    try {
      const scale = Math.min(1, maxEdge / Math.max(draft.width, draft.height));
      const width = Math.max(1, Math.round(draft.width * scale));
      const height = Math.max(1, Math.round(draft.height * scale));
      bitmap = await decodeScreenshotBitmap(draft.blob, { width, height });
      if (this.disposed) return;
      this.canvas.width = width;
      this.canvas.height = height;
      const context = this.canvas.getContext("2d");
      if (!context) throw new Error("Aperçu indisponible.");
      context.drawImage(bitmap, 0, 0, width, height);
      this.canvas.dataset.previewState = "ready";
    } catch {
      if (this.disposed) return;
      this.canvas.width = this.canvas.height = 0;
      this.canvas.hidden = true;
      this.canvas.dataset.previewState = "error";
      const error = document.createElement("p");
      error.setAttribute("role", "status");
      error.textContent = "Aperçu indisponible.";
      this.element.append(error);
    } finally {
      bitmap?.close();
      if (!this.disposed) this.element.setAttribute("aria-busy", "false");
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.canvas.width = this.canvas.height = 0;
    this.element.remove();
  }
}
