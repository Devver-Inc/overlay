/**
 * Comment Layer - Renders comment pins on the page
 */

import type { CommentItem } from "../types";

type PinClickHandler = (comment: CommentItem) => void;

export interface PinRenderItem {
  comment: CommentItem;
  x: number;
  y: number;
  index: number;
}

/**
 * CommentLayer manages the rendering of comment pins
 */
export class CommentLayer {
  private readonly layer: HTMLElement;
  private readonly pins = new Map<string, HTMLButtonElement>();
  private previewPin: HTMLElement | null = null;

  constructor(container: HTMLElement | ShadowRoot) {
    this.layer = document.createElement("div");
    this.layer.className = "devver-comment-layer";
    container.appendChild(this.layer);
  }

  /**
   * Render all comment pins
   */
  public render(items: PinRenderItem[], onPinClick: PinClickHandler): void {
    const visible = new Set<string>();
    for (const item of items) {
      const id = item.comment.id;
      visible.add(id);
      let pin = this.pins.get(id);
      if (!pin) {
        pin = document.createElement("button");
        pin.className = "devver-comment-pin";
        this.layer.insertBefore(pin, this.previewPin);
        this.pins.set(id, pin);
      }
      this.updatePin(pin, item, onPinClick);
    }
    for (const [id, pin] of this.pins) {
      if (visible.has(id)) continue;
      pin.remove();
      this.pins.delete(id);
    }
  }

  /**
   * Show a preview pin at the specified position
   */
  public showPreviewPin(x: number, y: number, index: number): void {
    this.removePreviewPin();

    this.previewPin = document.createElement("button");
    this.previewPin.className = "devver-comment-pin devver-comment-pin-preview";
    this.previewPin.style.left = `${x}px`;
    this.previewPin.style.top = `${y}px`;
    this.previewPin.textContent = String(index);

    this.layer.appendChild(this.previewPin);
  }

  /**
   * Remove the preview pin
   */
  public removePreviewPin(): void {
    this.previewPin?.remove();
    this.previewPin = null;
  }

  /**
   * Update a pin in place so scrolling and layout changes preserve focus.
   */
  private updatePin(pin: HTMLButtonElement, item: PinRenderItem, onPinClick: PinClickHandler): void {
    pin.style.left = `${item.x}px`;
    pin.style.top = `${item.y}px`;
    pin.title = item.comment.text;
    pin.textContent = String(item.index);
    pin.setAttribute("aria-label", `Commentaire ${item.index}: ${item.comment.text.slice(0, 50)}`);

    pin.onclick = (e) => {
      e.stopPropagation();
      onPinClick(item.comment);
    };
  }
}
