/**
 * Comment Drawer - Modal panel listing all comments
 */

import type { CommentItem } from "../types";
import { escapeHtml } from "../utils/sanitize";

type SelectHandler = (comment: CommentItem) => void;
type CloseHandler = () => void;

function sameIds(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
  return left.size === right.size && [...left].every((id) => right.has(id));
}

/**
 * Format date to short readable string
 */
function formatDateShort(dateStr: string): string {
  try {
    const date = new Date(dateStr);
    return date.toLocaleDateString("fr-FR", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

function formatPageLabel(pageUrl: string): string {
  if (!pageUrl) return "";

  try {
    const url = new URL(pageUrl, window.location.href);
    return `${url.pathname}${url.search}${url.hash}` || url.hostname;
  } catch {
    return pageUrl;
  }
}

/**
 * CommentDrawer displays a list of all comments in a centered modal panel
 */
export class CommentDrawer {
  private drawer: HTMLElement | null = null;
  private backdrop: HTMLElement | null = null;
  private isOpenState = false;
  private onCloseCallback: CloseHandler | null = null;
  private readonly container: HTMLElement | ShadowRoot;
  private renderedComments: CommentItem[] | null = null;
  private renderedUnavailable: ReadonlySet<string> = new Set();
  private renderedUncertain: ReadonlySet<string> = new Set();

  constructor(container: HTMLElement | ShadowRoot) {
    this.container = container;
  }

  /**
   * Open the drawer with a list of comments
   */
  public open(comments: CommentItem[], onSelect: SelectHandler, unavailable: ReadonlySet<string> = new Set(), uncertain: ReadonlySet<string> = new Set()): void {
    if (!this.drawer) {
      this.createDrawer();
    }
    if (!this.isOpenState || comments !== this.renderedComments ||
      !sameIds(unavailable, this.renderedUnavailable) || !sameIds(uncertain, this.renderedUncertain)) {
      this.renderList(comments, onSelect, unavailable, uncertain);
      this.renderedComments = comments;
      this.renderedUnavailable = unavailable;
      this.renderedUncertain = uncertain;
    }
    this.drawer?.classList.add("devver-comment-drawer-open");
    this.backdrop?.classList.add("devver-comment-drawer-backdrop-visible");
    this.isOpenState = true;
  }

  /**
   * Close the drawer
   */
  public close(): void {
    this.drawer?.classList.remove("devver-comment-drawer-open");
    this.backdrop?.classList.remove("devver-comment-drawer-backdrop-visible");
    this.isOpenState = false;
  }

  /**
   * Toggle the drawer open/closed
   */
  public toggle(comments: CommentItem[], onSelect: SelectHandler): void {
    if (this.isOpenState) {
      this.close();
    } else {
      this.open(comments, onSelect);
    }
  }

  /**
   * Check if drawer is open
   */
  public isOpen(): boolean {
    return this.isOpenState;
  }

  /**
   * Set close handler (called when drawer is closed via backdrop)
   */
  public setOnClose(handler: CloseHandler): void {
    this.onCloseCallback = handler;
  }

  /**
   * Create the drawer DOM elements
   */
  private createDrawer(): void {
    // Backdrop
    this.backdrop = document.createElement("div");
    this.backdrop.className = "devver-comment-drawer-backdrop";
    this.backdrop.addEventListener("click", () => {
      this.close();
      this.onCloseCallback?.();
    });
    this.container.appendChild(this.backdrop);

    // Drawer panel
    this.drawer = document.createElement("div");
    this.drawer.className = "devver-comment-drawer";
    this.container.appendChild(this.drawer);
  }

  /**
   * Render the list of comments
   */
  private renderList(comments: CommentItem[], onSelect: SelectHandler, unavailable: ReadonlySet<string>, uncertain: ReadonlySet<string>): void {
    if (!this.drawer) return;

    const count = comments.length;
    const countText = count === 0
      ? "Aucun commentaire"
      : count === 1
        ? "1 commentaire"
        : `${count} commentaires`;

    const list = comments
      .map((comment, index) => {
        const num = index + 1;
        const author = escapeHtml(comment.author || "Anonyme");
        const date = formatDateShort(comment.createdAt);
        const text = escapeHtml(
          comment.text.length > 60
            ? `${comment.text.slice(0, 57)}...`
            : comment.text
        );
        const pageLabel = escapeHtml(formatPageLabel(comment.pageUrl));

        return `
          <button class="devver-comment-drawer-item" data-id="${escapeHtml(comment.id)}">
            <span class="devver-comment-drawer-num">${num}</span>
            <div class="devver-comment-drawer-content">
              <div class="devver-comment-drawer-meta">
                <span class="devver-comment-drawer-author">${author}</span>
                <span class="devver-comment-drawer-date">${date}</span>
              </div>
              <div class="devver-comment-drawer-text">${text}</div>
              ${pageLabel ? `<div style="margin-top:4px;font-size:11px;color:var(--devver-text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${pageLabel}</div>` : ""}
              ${unavailable.has(comment.id) ? '<div class="devver-comment-drawer-text">Ancrage indisponible sur cette page</div>' : ""}
              ${uncertain.has(comment.id) ? '<div class="devver-comment-drawer-text">Page à confirmer</div>' : ""}
            </div>
          </button>
        `;
      })
      .join("");

    this.drawer.innerHTML = `
      <div class="devver-comment-drawer-header">
        <span>${countText}</span>
        <button class="devver-comment-drawer-close" aria-label="Fermer">×</button>
      </div>
      <div class="devver-comment-drawer-list">
        ${count > 0 ? list : '<div class="devver-comment-drawer-empty">Aucun commentaire sur ce projet</div>'}
      </div>
    `;

    // Close button handler
    const closeBtn = this.drawer.querySelector(".devver-comment-drawer-close");
    closeBtn?.addEventListener("click", () => {
      this.close();
      this.onCloseCallback?.();
    });

    // Item click handlers
    const items = this.drawer.querySelectorAll(".devver-comment-drawer-item");
    items.forEach((el) => {
      el.addEventListener("click", () => {
        const id = (el as HTMLElement).dataset.id;
        const found = comments.find((c) => c.id === id);
        if (found) {
          onSelect(found);
          this.close();
        }
      });
    });
  }
}
