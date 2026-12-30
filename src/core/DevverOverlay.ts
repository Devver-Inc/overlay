/**
 * DevverOverlay - Main orchestrator
 * Coordinates all comment overlay functionality
 */

import type {
  CommentApiConfig,
  CommentItem,
  DevverConfig,
  OverlayOptions,
  ScreenshotConfig,
  ReplayConfig,
  ReplayDraft,
  ReplayRecordingOptions,
} from "../types";
import { ScreenshotStore, type ScreenshotAttachment } from "../services/screenshotService";
import {
  CommentApiAuthError,
  CommentService,
} from "../services/commentService";
import {
  LogtoAuthError,
  LogtoAuthService,
} from "../services/logtoAuthService";
import { getStyles, injectLightDomStyles } from "../style";
import { Toolbar, type ToolbarButton } from "../ui/toolbar";
import { CommentLayer, type PinRenderItem } from "../ui/commentLayer";
import { CommentEditor } from "../ui/commentEditor";
import { CommentDrawer } from "../ui/commentDrawer";
import { Modal } from "../ui/modal";
import { ScreenshotPreview } from "../ui/screenshotPreview";
import { ReplayController } from "../replay/controller";
import { ReplayStore, ReplayAttachmentSaveError, InvalidReplayError } from "../replay/store";
import { replaySummary } from "../replay/summary";
import { SettingsPanel } from "../ui/settingsPanel";
import { escapeHtml, isCommentUi } from "../utils/sanitize";
import {
  buildAnchorData,
  AnchorResolver,
  resolveAbsolutePosition,
  type AnchorData,
} from "../utils/anchor";
import { LayoutTracker } from "./layoutTracker";
import {
  globalScope,
  getScrollPosition,
  getPageUrl,
  isSameProjectUrl,
  normalizePageUrl,
  scrollTo,
  watchUrlChanges,
} from "./globalScope";
import {
  isInViewport,
  calculateScrollTarget,
} from "../utils/position";

/** SVG Icons */
const ICONS = {
  comment: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>`,
  list: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>`,
  settings: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>`,
  login: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"></path><polyline points="10 17 15 12 10 7"></polyline><line x1="15" y1="12" x2="3" y2="12"></line></svg>`,
  user: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21a8 8 0 0 0-16 0"></path><circle cx="12" cy="7" r="4"></circle></svg>`,
};

const DEVVER_LOGO_WHITE_URL = "https://app.devver.app/logo.png";
const DEVVER_LOGO_BLACK_URL = "https://app.devver.app/favicon.png";

/** Default configuration */
const DEFAULT_CONFIG: Required<DevverConfig> = {
  position: "bottom-right",
  showButton: true,
  authorName: "Anonyme",
};

const PENDING_COMMENT_FOCUS_KEY = "devver-overlay-pending-comment-focus";

interface PendingCommentFocus {
  commentId: string;
  pageUrl: string;
}

/**
 * Format date to readable string
 */
function formatDate(dateStr: string): string {
  try {
    const date = new Date(dateStr);
    return date.toLocaleDateString("fr-FR", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return dateStr;
  }
}

function buildAuthButtonContent(isAuthenticated: boolean): string {
  const logoUrl = isAuthenticated ? DEVVER_LOGO_BLACK_URL : DEVVER_LOGO_WHITE_URL;
  const text = isAuthenticated ? "Logout" : "Login";

  return `
    <span class="devver-toolbar-auth-content">
      <img class="devver-toolbar-auth-logo" src="${logoUrl}" alt="" aria-hidden="true" />
      <span class="devver-toolbar-auth-text">${text}</span>
    </span>
  `;
}

/**
 * Main DevverOverlay class
 * Orchestrates comments, pins, drawer, and modal components
 */
export class DevverOverlay {
  // Configuration
  private readonly config: Required<DevverConfig>;
  private commentConfig: CommentApiConfig = { mode: "local" };

  // State
  private commentMode = false;
  private comments: CommentItem[] = [];
  private pageComments: CommentItem[] = [];
  private uncertainRoutes = new Set<string>();
  private unavailableAnchors = new Set<string>();
  private commentLoadId = 0;
  private commentSessionId = 0;
  private destroyed = false;
  private readonly anchorResolver = new AnchorResolver();
  private screenshotsEnabled = false;
  private screenshotRendererUrl: string | undefined;
  private readonly screenshotStore = new ScreenshotStore();
  private readonly replayController: ReplayController;
  private readonly replayStore = new ReplayStore();
  private pendingReplay: ReplayDraft | undefined;
  private readonly layoutTracker: LayoutTracker;
  private stopWatchingUrl = (): void => {};
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private pageUrl: string;
  private authorName: string;

  // Shadow DOM
  private readonly shadowHost: HTMLElement;
  private readonly shadowRoot: ShadowRoot;

  // Services
  private readonly commentService: CommentService;
  private readonly authService: LogtoAuthService;

  // UI Components
  private readonly modal: Modal;
  private readonly toolbar: Toolbar | null;
  private readonly commentLayer: CommentLayer;
  private readonly commentEditor: CommentEditor;
  private readonly commentDrawer: CommentDrawer;
  private readonly settingsPanel: SettingsPanel;
  private commentModeBackdrop: HTMLElement | null = null;

  constructor(config: DevverConfig = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.pageUrl = getPageUrl();

    // Create Shadow DOM container
    this.shadowHost = document.createElement("div");
    this.shadowHost.id = "devver-overlay-root";
    // Full viewport coverage but non-interactive - children with pointer-events:auto will still receive clicks
    this.shadowHost.style.cssText = "position:fixed;inset:0;z-index:2147483647;pointer-events:none;";
    document.body.appendChild(this.shadowHost);

    // Attach Shadow DOM
    this.shadowRoot = this.shadowHost.attachShadow({ mode: "open" });

    // Inject styles into Shadow DOM
    this.injectShadowStyles();

    // Initialize services
    this.authService = new LogtoAuthService();
    this.commentService = new CommentService(this.commentConfig, this.pageUrl);

    // Initialize UI components (all render into Shadow DOM)
    this.modal = new Modal(this.shadowRoot);
    this.commentLayer = new CommentLayer(this.shadowRoot);
    this.commentEditor = new CommentEditor(this.shadowRoot);
    this.commentDrawer = new CommentDrawer(this.shadowRoot);
    this.settingsPanel = new SettingsPanel(this.shadowRoot);
    this.replayController = new ReplayController(this.shadowHost, () => {
      this.pendingReplay = undefined;
      this.disableCommentModeVisuals();
      this.commentEditor.setSuspended(true);
      this.commentDrawer.close();
      this.settingsPanel.close();
      this.modal.destroy();
    }, () => {
      if (!this.destroyed) {
        this.commentEditor.setSuspended(this.replayController.busy);
        this.setToolbarButtons();
      }
    }, draft => {
      if (this.commentEditor.isOpen()) {
        this.commentEditor.setReplay(draft);
      } else {
        this.pendingReplay = draft;
        this.enableComments();
      }
    });

    // Get author name from settings or config
    this.authorName = this.settingsPanel.getAuthorName() || this.config.authorName;

    // Listen for author name changes
    this.settingsPanel.setOnChange((name) => {
      if (this.authService.isAuthenticated()) return;
      this.authorName = name;
      // Update comment editor if open
      this.commentEditor.updateAuthorName(name);
    });

    // Listen for toolbar position changes
    this.settingsPanel.setOnPositionChange((position) => {
      this.toolbar?.setPosition(position);
    });

    // Listen for panel close events (when closed via backdrop)
    this.settingsPanel.setOnClose(() => {
      this.updateToolbarState();
    });

    this.commentDrawer.setOnClose(() => {
      this.updateToolbarState();
    });

    // Create toolbar
    this.toolbar = this.config.showButton ? this.createToolbar() : null;

    // Apply saved toolbar position
    if (this.toolbar) {
      const savedPosition = this.settingsPanel.getToolbarPosition();
      this.toolbar.setPosition(savedPosition);
    }

    // Create comment mode backdrop
    this.createCommentModeBackdrop();

    this.layoutTracker = new LayoutTracker(this.shadowHost, (anchorsDirty) => {
      if (anchorsDirty) this.anchorResolver.invalidate();
      this.renderComments();
    });

    // Setup
    this.setup();
  }

  // ============================================
  // SHADOW DOM SETUP
  // ============================================

  /**
   * Inject styles into the Shadow DOM
   */
  private injectShadowStyles(): void {
    const style = document.createElement("style");
    style.textContent = getStyles();
    this.shadowRoot.appendChild(style);
  }

  // ============================================
  // SETUP & INITIALIZATION
  // ============================================

  /**
   * Setup event listeners and inject styles
   */
  private setup(): void {
    // Inject light DOM styles (cursor styles that need to affect the host page)
    injectLightDomStyles();

    // Global click handler for comment placement
    document.addEventListener("click", this.handleCommentClick, true);

    // Keyboard handler
    document.addEventListener("keydown", this.handleEscape);

    // Watch for URL changes (SPA support)
    this.stopWatchingUrl = watchUrlChanges(() => this.handleUrlChange());

    // Load initial comments
    void this.loadComments();
  }

  /**
   * Handle URL changes (for SPAs with routers)
   */
  private handleUrlChange(): void {
    if (this.destroyed) return;
    const pageUrl = getPageUrl();
    if (pageUrl === this.pageUrl) return;
    this.pageUrl = pageUrl;
    this.anchorResolver.clear();
    this.updatePageComments();

    // Keep an editor suspended while its interaction crosses SPA routes.
    if (this.replayController.busy) this.disableCommentModeVisuals();
    else this.disableComments();
    this.commentDrawer.close();
    this.settingsPanel.close();
    this.modal.close();
    this.updateToolbarState();

    // Update service with new page URL
    this.commentService.updatePageUrl(this.pageUrl);

    // Reload comments for the new page
    this.scheduleRender();
    void this.loadComments();
  }

  /**
   * Load comments from service
   */
  private async loadComments(): Promise<void> {
    if (this.destroyed) return;
    const loadId = ++this.commentLoadId;
    try {
      const comments = await this.commentService.fetchComments();
      if (loadId !== this.commentLoadId) return;
      this.setComments(comments);
      this.scheduleRender();
      this.updateToolbarBadge();
      this.focusPendingCommentIfNeeded();
    } catch (error) {
      if (loadId !== this.commentLoadId) return;
      if (error instanceof CommentApiAuthError) {
        this.setComments([]);
        this.commentLayer.render([], (comment) => this.focusComment(comment));
        this.updateToolbarBadge();
        this.setToolbarButtons();
        if (
          error.code === "access_denied" &&
          this.requiresAuthenticatedComments() &&
          this.authService.isAuthenticated()
        ) {
          this.showProjectAccessDeniedMessage();
        }
        return;
      }

      console.warn("[DevverOverlay] Unable to load comments", error);
    }
  }

  /**
   * Create the comment mode backdrop element
   */
  private createCommentModeBackdrop(): void {
    this.commentModeBackdrop = document.createElement("div");
    this.commentModeBackdrop.className = "devver-comment-mode-backdrop";
    this.shadowRoot.appendChild(this.commentModeBackdrop);
  }

  // ============================================
  // TOOLBAR
  // ============================================

  /**
   * Create the toolbar with buttons
   */
  private createToolbar(): Toolbar {
    const toolbar = new Toolbar(this.shadowRoot);
    this.setToolbarButtons(toolbar);
    return toolbar;
  }

  /**
   * Set toolbar buttons according to current auth configuration.
   */
  private setToolbarButtons(toolbar = this.toolbar): void {
    if (!toolbar) return;

    const buttons: ToolbarButton[] = [
      {
        id: "comment",
        icon: ICONS.comment,
        label: "Mode commentaire",
        onClick: () => this.toggleCommentMode(),
      },
      {
        id: "list",
        icon: ICONS.list,
        label: "Liste des commentaires",
        onClick: () => this.toggleDrawer(),
        badge: this.comments.length,
      },
      {
        id: "settings",
        icon: ICONS.settings,
        label: "Paramètres",
        onClick: () => this.toggleSettings(),
      },
    ];

    if (this.replayController.enabled) buttons.push({
      id: "replay",
      icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3" fill="currentColor"/></svg>',
      label: this.replayController.recording ? "Arrêter l’enregistrement DOM" : "Enregistrer une interaction",
      onClick: () => { if (this.replayController.busy) void this.replayController.stop(); else this.replayController.open(); },
    });

    if (this.authService.isConfigured()) {
      const isAuthenticated = this.authService.isAuthenticated();
      buttons.push({
        id: "auth",
        icon: buildAuthButtonContent(isAuthenticated),
        label: isAuthenticated ? "Logout Devver" : "Login Devver",
        className: "devver-toolbar-btn-auth",
        onClick: () => {
          void this.toggleAuth();
        },
      });
    }

    toolbar.setButtons(buttons);
    this.updateToolbarState();
    this.updateToolbarBadge();
  }

  /**
   * Update toolbar button states
   */
  private updateToolbarState(): void {
    this.toolbar?.setActive("comment", this.commentMode);
    this.toolbar?.setActive("list", this.commentDrawer.isOpen());
    this.toolbar?.setActive("settings", this.settingsPanel.isOpen());
    this.toolbar?.setActive("auth", this.authService.isAuthenticated());

    // Shift toolbar when any drawer is open
    const drawerOpen = this.commentDrawer.isOpen() || this.settingsPanel.isOpen();
    this.toolbar?.setDrawerOpen(drawerOpen);
  }

  /**
   * Update toolbar badge with comment count
   */
  private updateToolbarBadge(): void {
    this.toolbar?.setBadge("list", this.comments.length);
  }

  // ============================================
  // RENDERING
  // ============================================

  /**
   * Schedule a render on the next animation frame
   * Prevents multiple renders in the same frame
   */
  private scheduleRender(): void {
    if (!this.destroyed) this.layoutTracker.schedule();
  }

  /**
   * Render all comment pins
   */
  private renderComments(): void {
    if (this.destroyed) return;
    this.anchorResolver.beginFrame();
    const scroll = getScrollPosition();
    const pageComments = this.getCurrentPageComments();

    const pins: PinRenderItem[] = [];
    const unavailable = new Set<string>();
    pageComments.forEach((comment, index) => {
      const pos = resolveAbsolutePosition(comment, this.anchorResolver);
      if (pos.anchorUnavailable) unavailable.add(comment.id);
      pins.push({
        comment,
        x: pos.x - scroll.x,
        y: pos.y - scroll.y,
        index: index + 1,
      });
    });

    this.unavailableAnchors = unavailable;
    this.layoutTracker.setTargets(this.anchorResolver.targets);
    this.commentLayer.render(pins, (comment) => this.focusComment(comment));

    // Update drawer if open
    if (this.commentDrawer.isOpen()) {
      this.commentDrawer.open(this.comments, (c) => this.focusComment(c), unavailable, this.uncertainRoutes);
    }
  }

  // ============================================
  // COMMENT MODE
  // ============================================

  /**
   * Toggle comment mode on/off
   */
  private toggleCommentMode(): void {
    if (this.commentMode) {
      this.disableComments();
    } else {
      this.enableComments();
    }
  }

  /**
   * Enable comment mode
   */
  public enableComments(config?: CommentApiConfig): void {
    if (this.destroyed) return;
    if (config) {
      this.configureComments(config);
    }
    if (this.replayController.busy) return;
    this.replayController.close();

    if (this.requiresAuthenticatedComments() && !this.authService.isAuthenticated()) {
      this.requestSignIn();
      return;
    }

    // Close other panels first
    this.settingsPanel.close();
    this.commentDrawer.close();

    this.commentMode = true;
    document.body.classList.add("devver-comment-mode");
    this.commentModeBackdrop?.classList.add("devver-visible");
    this.updateToolbarState();
  }

  /**
   * Disable comment mode
   */
  public disableComments(): void {
    this.commentMode = false;
    this.updateToolbarState();
    this.commentEditor.close();
    this.commentLayer.removePreviewPin();
    document.body.classList.remove("devver-comment-mode");
    this.commentModeBackdrop?.classList.remove("devver-visible");
  }

  /**
   * Disable comment mode visuals only (cursor, backdrop)
   * Used when placing a pin but editor is still open
   */
  private disableCommentModeVisuals(): void {
    this.commentMode = false;
    this.updateToolbarState();
    document.body.classList.remove("devver-comment-mode");
    this.commentModeBackdrop?.classList.remove("devver-visible");
  }

  /**
   * Configure the comment service
   */
  public configureComments(config: CommentApiConfig): void {
    if (this.destroyed) return;
    this.pendingReplay = undefined;
    this.replayController.clear();
    this.commentLoadId++;
    this.anchorResolver.clear();
    this.disableComments();
    this.commentDrawer.close();
    this.modal.destroy();
    this.setComments([]);
    this.commentConfig = { ...this.commentConfig, ...config };
    this.authService.configure(
      this.commentConfig.logto,
      this.commentConfig.baseUrl,
      this.getAuthOrganizationId(),
    );
    this.commentService.updateConfig(this.buildCommentServiceConfig());
    this.setToolbarButtons();
    void this.initializeConfiguredComments();
  }

  private buildCommentServiceConfig(): CommentApiConfig {
    const requiresAuth = this.requiresAuthenticatedComments();
    const authenticatedEmail = this.getAuthenticatedCommentEmail();
    const authTokenProvider =
      this.commentConfig.authTokenProvider ??
      (this.authService.isConfigured()
        ? () =>
            this.authService.getAccessToken(
              this.commentConfig.baseUrl,
              this.getAuthOrganizationId(),
            )
        : undefined);

    return {
      ...this.commentConfig,
      authTokenProvider,
      requiresAuth,
      guestEmail: this.commentConfig.guestEmail ?? authenticatedEmail,
    };
  }

  private async initializeConfiguredComments(): Promise<void> {
    try {
      const handledCallback = await this.authService.handleRedirectCallbackIfNeeded();
      if (this.authService.isAuthenticated()) {
        this.applyAuthenticatedAuthorName();
        this.commentService.updateConfig(this.buildCommentServiceConfig());
      } else {
        this.clearAuthenticatedAuthorName();
      }

      if (handledCallback) {
        this.setToolbarButtons();
      }
    } catch (error) {
      console.warn("[DevverOverlay] Logto callback failed", error);
      this.showAuthMessage("Connexion impossible", "La connexion Logto n'a pas pu être finalisée.");
    }

    await this.loadComments();
  }

  /**
   * Get list of all comments
   */
  public listComments(): CommentItem[] {
    return [...this.comments];
  }

  /**
   * Set author name for new comments
   */
  public setAuthorName(name: string): void {
    if (this.authService.isAuthenticated()) return;
    this.authorName = name;
  }

  public async signIn(): Promise<void> {
    await this.authService.signIn();
    this.applyAuthenticatedAuthorName();
    this.commentService.updateConfig(this.buildCommentServiceConfig());
    this.setToolbarButtons();
    await this.loadComments();
  }

  public async signOut(): Promise<void> {
    this.commentSessionId++;
    this.commentLoadId++;
    this.pendingReplay = undefined;
    this.disableComments();
    this.replayController.clear();
    this.modal.destroy();
    this.commentDrawer.close();
    await this.authService.signOut();
    this.clearAuthenticatedAuthorName();
    this.commentService.updateConfig(this.buildCommentServiceConfig());
    this.setToolbarButtons();
    await this.loadComments();
  }

  public isAuthenticated(): boolean {
    return this.authService.isAuthenticated();
  }

  private async toggleAuth(): Promise<void> {
    try {
      if (this.authService.isAuthenticated()) {
        await this.signOut();
        return;
      }

      await this.signIn();
    } catch (error) {
      this.showSignInError(error);
    }
  }

  private requiresAuthenticatedComments(): boolean {
    return (
      this.commentConfig.mode === "api" &&
      this.commentConfig.overlayAccessControl?.commentPermission === "team_only"
    );
  }

  // The sign-in popup and the token cache key both need the organization, so a
  // signed-in commenter is scoped to it, whatever the permission. The auth portal
  // now requires it; without it, email_required previews could not sign in.
  private getAuthOrganizationId(): string | undefined {
    return this.commentConfig.mode === "api"
      ? this.commentConfig.organizationId
      : undefined;
  }

  private getAuthenticatedCommentEmail(): string | undefined {
    if (
      this.commentConfig.mode !== "api" ||
      this.commentConfig.overlayAccessControl?.commentPermission !== "email_required" ||
      !this.authService.isAuthenticated()
    ) {
      return undefined;
    }

    return this.authService.getUserEmail() ?? undefined;
  }

  private requiresGuestEmailField(): boolean {
    return (
      this.commentConfig.overlayAccessControl?.commentPermission === "email_required" &&
      !this.commentConfig.guestEmail &&
      !this.getAuthenticatedCommentEmail()
    );
  }

  private applyAuthenticatedAuthorName(): void {
    if (!this.authService.isAuthenticated()) {
      this.clearAuthenticatedAuthorName();
      return;
    }

    const displayName =
      this.authService.getUserDisplayName() ??
      this.authService.getUserEmail() ??
      "Utilisateur Devver";
    this.authorName = displayName;
    this.settingsPanel.setAuthorLock(displayName);
    this.commentEditor.updateAuthorName(displayName);
  }

  private clearAuthenticatedAuthorName(): void {
    this.settingsPanel.clearAuthorLock();
    this.authorName = this.settingsPanel.getAuthorName() || this.config.authorName;
    this.commentEditor.updateAuthorName(this.authorName);
  }

  private showAuthMessage(title: string, message: string): void {
    this.modal.show({
      title,
      content: `<p>${escapeHtml(message)}</p>`,
      closeOnClickOutside: true,
      showBackdrop: true,
    });
  }

  private showOrganizationAccessDeniedMessage(): void {
    this.showAuthMessage(
      "Accès organisation refusé",
      "Vous n'êtes pas dans l'organisation Devver associée à ce projet. Demandez à un administrateur de l'organisation de vous ajouter, puis réessayez.",
    );
  }

  private showProjectAccessDeniedMessage(): void {
    this.showAuthMessage(
      "Accès projet refusé",
      "Vous êtes connecté à Devver, mais votre compte n'est pas associé à ce projet. Demandez à un administrateur du projet de vous ajouter à l'équipe.",
    );
  }

  private showSignInError(error: unknown): void {
    if (error instanceof LogtoAuthError) {
      switch (error.code) {
        case "organization_access_denied":
          this.showOrganizationAccessDeniedMessage();
          return;
        case "token_unavailable":
          this.showAuthMessage(
            "Connexion incomplète",
            "Devver n'a pas pu récupérer le token d'accès pour ce projet. Vérifiez que votre compte a accès à l'organisation Devver associée.",
          );
          return;
        case "popup_blocked":
          this.showAuthMessage(
            "Popup bloqué",
            "Votre navigateur a bloqué la fenêtre de connexion Devver. Autorisez les popups pour cette page, puis réessayez.",
          );
          return;
        case "popup_closed":
          this.showAuthMessage(
            "Connexion annulée",
            "La fenêtre de connexion Devver a été fermée avant la fin de l'authentification.",
          );
          return;
        case "timeout":
          this.showAuthMessage(
            "Connexion expirée",
            "La connexion Devver a pris trop de temps. Réessayez depuis le bouton Login.",
          );
          return;
        case "not_configured":
          this.showAuthMessage(
            "Connexion indisponible",
            "La configuration Logto est manquante pour cet overlay.",
          );
          return;
        default:
          this.showAuthMessage(
            "Connexion impossible",
            "La connexion Devver n'a pas pu être finalisée. La raison est affichée dans la fenêtre de connexion.",
          );
          return;
      }
    }

    console.warn("[DevverOverlay] Sign-in failed", error);
    this.showAuthMessage(
      "Connexion impossible",
      "La connexion Devver n'a pas pu être finalisée.",
    );
  }

  private requestSignIn(): void {
    if (!this.authService.isConfigured()) {
      this.showAuthMessage(
        "Connexion indisponible",
        "La configuration Logto est manquante pour cet overlay.",
      );
      return;
    }

    void this.signIn().catch((error) => this.showSignInError(error));
  }

  // ============================================
  // SETTINGS
  // ============================================

  /**
   * Toggle settings panel
   */
  private toggleSettings(): void {
    if (this.settingsPanel.isOpen()) {
      this.settingsPanel.close();
    } else {
      // Close other panels first
      this.disableComments();
      this.commentDrawer.close();
      this.settingsPanel.open();
    }
    this.updateToolbarState();
  }

  // ============================================
  // EVENT HANDLERS
  // ============================================

  /**
   * Handle click events for comment placement
   */
  private readonly handleCommentClick = (e: MouseEvent): void => {
    if (!this.commentMode) return;
    if (isCommentUi(e.target)) return;

    // Check if click is inside shadow DOM (on our UI elements)
    const path = e.composedPath();
    if (path.includes(this.shadowHost)) return;

    e.preventDefault();
    e.stopPropagation();

    const anchor = buildAnchorData(e);

    // Show preview pin immediately
    const previewIndex = this.getCurrentPageComments().length + 1;
    this.commentLayer.showPreviewPin(e.clientX, e.clientY, previewIndex);

    // Disable comment mode (cursor returns to normal, backdrop disappears)
    this.disableCommentModeVisuals();

    this.openCommentEditor(e.clientX, e.clientY, anchor);
  };

  /**
   * Handle escape key
   */
  private readonly handleEscape = (e: KeyboardEvent): void => {
    if (e.key !== "Escape") return;

    if (this.replayController.visible) {
      this.replayController.close();
      return;
    }

    if (this.modal.isOpen()) {
      this.modal.close();
      return;
    }

    if (this.settingsPanel.isOpen()) {
      this.settingsPanel.close();
      this.updateToolbarState();
      return;
    }

    if (this.commentEditor.isOpen()) {
      this.commentEditor.close();
      this.disableComments();
      return;
    }

    if (this.commentDrawer.isOpen()) {
      this.commentDrawer.close();
      this.updateToolbarState();
      return;
    }

    if (this.commentMode) {
      this.disableComments();
      return;
    }

    this.modal.close();
  };

  // ============================================
  // COMMENT OPERATIONS
  // ============================================

  /**
   * Open the comment editor at a specific position
   */
  private openCommentEditor(clientX: number, clientY: number, anchor: AnchorData): void {
    const requireEmail = this.requiresGuestEmailField();
    const submission: {comment?: CommentItem; pageUrl: string} = {pageUrl: this.pageUrl};
    const initialReplay = this.pendingReplay;
    this.pendingReplay = undefined;

    this.commentEditor.open({
      x: clientX,
      y: clientY,
      authorName: this.authorName,
      lockAuthor: this.authService.isAuthenticated(),
      requireEmail,
      screenshots: this.screenshotsEnabled,
      captureHost: this.shadowHost,
      rendererUrl: this.screenshotRendererUrl,
      replay: this.replayController.enabled ? {
        initial: initialReplay,
        getDraft: () => this.replayController.getDraft(),
        onRecord: () => { void this.replayController.start().catch(() => {}); },
        onRead: (draft, returnFocus) => this.replayController.showAttachment(draft, returnFocus),
      } : undefined,
      onSubmit: async (text, guestEmail, screenshots, replay) => {
        // Remove preview pin (will be replaced by real pin after save)
        this.commentLayer.removePreviewPin();
        await this.saveComment(text, anchor, guestEmail, screenshots, replay, submission);
      },
      onCancel: () => {
        // Remove preview pin on cancel
        this.commentLayer.removePreviewPin();
      },
      onChangeAuthor: () => {
        this.settingsPanel.open();
        this.updateToolbarState();
      },
    });
  }

  /**
   * Save a new comment
   */
  private async saveComment(text: string, anchor: AnchorData, guestEmail?: string, screenshots: readonly ScreenshotAttachment[] = [], replay?: ReplayDraft, submission: {comment?: CommentItem; pageUrl?: string} = {}): Promise<void> {
    const context = this.commentConfig;
    const sessionId = this.commentSessionId;
    const current = (): boolean => !this.destroyed && context === this.commentConfig && sessionId === this.commentSessionId;
    const pageUrl = submission.pageUrl ?? this.pageUrl;
    const attachmentScope = this.getAttachmentScope();
    try {
      const resolvedGuestEmail =
        guestEmail ?? this.commentConfig.guestEmail ?? this.getAuthenticatedCommentEmail();
      const comment = submission.comment ?? await this.commentService.createComment({
        text,
        x: anchor.pageX,
        y: anchor.pageY,
        pageUrl,
        normX: anchor.normX,
        normY: anchor.normY,
        anchorSelector: anchor.anchorSelector,
        anchorOffsetX: anchor.anchorOffsetX,
        anchorOffsetY: anchor.anchorOffsetY,
      }, this.authorName, resolvedGuestEmail);
      submission.comment = comment;

      if (!current()) return;
      if (pageUrl === this.pageUrl) this.anchorResolver.seed(anchor);
      this.setComments([...this.comments, comment]);
      this.scheduleRender();
      this.updateToolbarBadge();
      let replayFailed = false;
      let imagesFailed = false;
      if (replay && this.replayController.enabled) {
        try {
          await this.replayStore.put(attachmentScope, comment.id, replay);
        } catch { replayFailed = true; }
        if (!current()) return;
        if (!replayFailed) this.replayController.consumeDraft(replay);
      }
      if (screenshots.length && this.screenshotsEnabled) {
        try {
          await this.screenshotStore.put(attachmentScope, comment.id, screenshots);
        } catch { imagesFailed = true; }
      }
      if (!current()) return;
      if (replayFailed) throw new ReplayAttachmentSaveError(imagesFailed ? "failed" : screenshots.length && this.screenshotsEnabled ? "saved" : "none");
      if (imagesFailed) this.showAuthMessage(
        "Commentaire enregistré", "Le commentaire a été enregistré, mais ses images n’ont pas pu être enregistrées.",
      );
    } catch (error) {
      if (!current()) return;
      if (error instanceof CommentApiAuthError) {
        if (error.code === "access_denied" && this.requiresAuthenticatedComments()) {
          this.showProjectAccessDeniedMessage();
        } else {
          this.showAuthMessage(
            error.code === "access_denied" ? "Accès refusé" : "Connexion requise",
            error.code === "access_denied"
              ? "Votre compte n'a pas accès aux commentaires de ce projet."
              : "Connectez-vous à Devver pour publier un commentaire.",
          );
        }
        if (error.code === "auth_required") this.requestSignIn();
        // The editor must retain its text and images when publication fails.
        throw error;
      }

      throw error;
    }
  }

  /**
   * Focus on a specific comment (scroll to it and show modal)
   */
  private focusComment(comment: CommentItem): void {
    if (this.destroyed) return;
    if (this.uncertainRoutes.has(comment.id)) {
      this.showCommentModal(comment);
      return;
    }
    if (comment.pageUrl && !this.isCommentOnCurrentPage(comment)) {
      this.navigateToCommentPage(comment);
      return;
    }

    this.anchorResolver.beginFrame();
    const pos = resolveAbsolutePosition(comment, this.anchorResolver);
    const scroll = getScrollPosition();
    const viewportX = pos.x - scroll.x;
    const viewportY = pos.y - scroll.y;

    // Check if we need to scroll
    if (!isInViewport(viewportX, viewportY)) {
      const target = calculateScrollTarget(pos.x, pos.y);
      scrollTo(target.x, target.y);

      // Show modal after scroll completes
      this.defer(() => {
        if (comment.pageUrl && !this.isCommentOnCurrentPage(comment)) return;
        this.anchorResolver.beginFrame();
        const position = resolveAbsolutePosition(comment, this.anchorResolver);
        const newScroll = getScrollPosition();
        this.showCommentModal(comment, {
          x: position.x - newScroll.x,
          y: position.y - newScroll.y,
        });
      }, 350);
    } else {
      this.showCommentModal(comment, { x: viewportX, y: viewportY });
    }
  }

  /**
   * Show the comment detail modal
   */
  private showCommentModal(comment: CommentItem, anchor: { x: number; y: number } | null = null): void {
    // Find comment index
    const index = this.comments.findIndex((c) => c.id === comment.id) + 1;
    const author = comment.author || "Anonyme";
    const date = formatDate(comment.createdAt);
    const uncertainRoute = this.uncertainRoutes.has(comment.id);

    const content = `
      <div style="margin-bottom: 12px;">
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
          <span style="font-weight: 600; color: var(--devver-text);">${escapeHtml(author)}</span>
          <span style="color: var(--devver-text-muted); font-size: 12px;">•</span>
          <span style="color: var(--devver-text-muted); font-size: 12px;">${escapeHtml(date)}</span>
        </div>
        <p style="margin: 0; white-space: pre-wrap;">${escapeHtml(comment.text)}</p>
        ${this.screenshotsEnabled ? '<section class="devver-saved-capture" data-saved-capture hidden></section>' : ""}
        ${this.replayController.enabled ? '<section class="devver-comment-replay" data-saved-replay hidden></section>' : ""}
        ${uncertainRoute
          ? '<p>La page d’origine de ce commentaire est à confirmer.</p><button type="button" data-devver-bind-route>Afficher sur cette page</button><p>Ce choix est enregistré dans ce navigateur.</p>'
          : this.unavailableAnchors.has(comment.id) ? '<p style="margin-top:8px;">Élément introuvable. Position enregistrée utilisée.</p>' : ""}
      </div>
    `;

    const previews = new Map<string, ScreenshotPreview>();
    this.modal.show({
      title: `Commentaire #${index}`,
      content,
      closeOnClickOutside: true,
      showBackdrop: false,
      anchorX: anchor?.x,
      anchorY: anchor?.y,
      onClose: () => {
        for (const preview of previews.values()) preview.dispose();
        previews.clear();
      },
    });
    const captureSection = this.shadowRoot.querySelector<HTMLElement>("[data-saved-capture]");
    const scope = this.getAttachmentScope();
    if (captureSection) void this.screenshotStore.get(scope, comment.id).then((stored) => {
      if (!captureSection.isConnected || scope !== this.getAttachmentScope()) return;
      let captures = stored;
      const render = (): void => {
        if (!captureSection.isConnected || scope !== this.getAttachmentScope()) return;
        const note = document.createElement("p");
        note.textContent = captures.length === 1
          ? "1 image jointe au commentaire."
          : `${captures.length} images jointes au commentaire.`;
        const gallery = document.createElement("div");
        gallery.className = "devver-saved-capture-list";
        for (const [index, capture] of captures.entries()) {
          const label = `Image ${index + 1} associée au commentaire`;
          let preview = previews.get(capture.id);
          if (!preview) { preview = new ScreenshotPreview(capture, label, 720); previews.set(capture.id, preview); }
          preview.setLabel(label);
          const item = document.createElement("div");
          item.className = "devver-capture-item";
          item.dataset.imageId = capture.id;
          const remove = document.createElement("button");
          remove.type = "button";
          remove.textContent = `Supprimer l’image ${index + 1}`;
          remove.addEventListener("click", async () => {
            remove.disabled = true;
            try {
              await this.screenshotStore.delete(scope, comment.id, capture.id);
              previews.get(capture.id)?.dispose();
              previews.delete(capture.id);
              captures = captures.filter((image) => image.id !== capture.id);
              render();
            } catch {
              note.textContent = "L’image n’a pas pu être supprimée. Réessayez.";
              remove.disabled = false;
            }
          });
          item.append(preview.element, remove);
          gallery.append(item);
        }
        captureSection.replaceChildren(note, gallery);
        captureSection.hidden = captures.length === 0;
      };
      render();
    }, () => {});
    const replaySection = this.shadowRoot.querySelector<HTMLElement>("[data-saved-replay]");
    if (replaySection) {
      const current = (): boolean => replaySection.isConnected && scope === this.getAttachmentScope() && !this.destroyed;
      const render = (replay?: ReplayDraft, invalid = false): void => {
        if (!current()) return;
        const available = this.replayController.getDraft();
        replaySection.hidden = !replay && !available && !invalid;
        const note = document.createElement("p");
        note.textContent = invalid ? "Ce replay est incompatible ou endommagé. Vous pouvez le supprimer." : replay ? `Replay joint · ${replaySummary(replay)}` : "";
        const status = document.createElement("p"); status.setAttribute("role", "status");
        const actions = document.createElement("div");
        const action = (label: string, name: string, handler: (button: HTMLButtonElement) => void): void => {
          const button = document.createElement("button"); button.type = "button"; button.textContent = label;
          button.dataset.savedReplayAction = name;
          button.onclick = () => handler(button); actions.append(button);
        };
        const perform = async (operation: () => Promise<void>, next: ReplayDraft | undefined): Promise<void> => {
          actions.querySelectorAll("button").forEach(button => { button.disabled = true; });
          try { await operation(); if (current()) render(next); }
          catch {
            if (!current()) return;
            status.textContent = "Le replay n’a pas pu être mis à jour. Réessayez.";
            actions.querySelectorAll("button").forEach(button => { button.disabled = false; });
          }
        };
        if (replay || invalid) {
          if (replay) action("Lire le replay", "read", button => this.replayController.showAttachment(replay, button));
          action("Supprimer le replay", "remove", () => { void perform(() => this.replayStore.delete(scope, comment.id), undefined); });
        } else if (available) {
          action("Joindre le replay enregistré", "attach", () => {
            void perform(async () => {
              await this.replayStore.put(scope, comment.id, available);
              if (current()) this.replayController.consumeDraft(available);
            }, available);
          });
        }
        replaySection.replaceChildren(note, actions, status);
      };
      void this.replayStore.get(scope, comment.id).then(render, error => {
        if (!current()) return;
        if (error instanceof InvalidReplayError) { render(undefined, true); return; }
        replaySection.hidden = false;
        replaySection.textContent = "Impossible de charger le replay enregistré.";
      });
    }
    this.shadowRoot.querySelector("[data-devver-bind-route]")?.addEventListener("click", () => {
      try {
        const bound = this.commentService.bindCommentToPage(comment, this.pageUrl);
        this.setComments(this.comments.map((item) => item.id === bound.id ? bound : item));
        this.scheduleRender();
        this.focusComment(bound);
      } catch {
        this.showAuthMessage("Choix non enregistré", "Le stockage de ce navigateur est indisponible. Le commentaire est conservé.");
      }
    });
  }

  private setComments(comments: CommentItem[]): void {
    this.comments = [...new Map(comments.map((comment) => [comment.id, comment])).values()];
    this.updatePageComments();
  }

  private updatePageComments(): void {
    this.pageComments = this.comments.filter((comment) => this.isCommentOnCurrentPage(comment));
    const documentUrl = this.pageUrl.split("#")[0];
    this.uncertainRoutes = new Set(this.pageUrl === documentUrl ? [] : this.comments
      .filter((comment) => comment.pageUrl && normalizePageUrl(comment.pageUrl) === documentUrl)
      .map((comment) => comment.id));
    this.anchorResolver.retain(new Set(this.pageComments.flatMap((comment) => comment.anchorSelector ? [comment.anchorSelector] : [])));
    this.layoutTracker.setActive(this.pageComments.length > 0);
    if (!this.pageComments.length) {
      this.unavailableAnchors.clear();
      this.commentLayer.render([], (comment) => this.focusComment(comment));
    }
    if (this.commentDrawer.isOpen()) {
      this.commentDrawer.open(this.comments, (comment) => this.focusComment(comment), this.unavailableAnchors, this.uncertainRoutes);
    }
  }

  private getCurrentPageComments(): CommentItem[] {
    return this.pageComments;
  }

  private isCommentOnCurrentPage(comment: CommentItem): boolean {
    return Boolean(
      comment.pageUrl &&
        normalizePageUrl(comment.pageUrl) === this.pageUrl,
    );
  }

  private navigateToCommentPage(comment: CommentItem): void {
    // Anyone who can comment chooses this URL.
    if (!isSameProjectUrl(comment.pageUrl)) {
      this.showCommentModal(comment);
      return;
    }
    this.savePendingCommentFocus(comment);
    if (globalScope.location) {
      globalScope.location.href = comment.pageUrl;
    }
  }

  private getPendingCommentFocusKey(): string {
    return `${PENDING_COMMENT_FOCUS_KEY}:${this.commentConfig.projectId ?? "local"}`;
  }

  private savePendingCommentFocus(comment: CommentItem): void {
    try {
      sessionStorage.setItem(
        this.getPendingCommentFocusKey(),
        JSON.stringify({
          commentId: comment.id,
          pageUrl: comment.pageUrl,
        } satisfies PendingCommentFocus),
      );
    } catch {
      // sessionStorage may be unavailable in restricted browser contexts.
    }
  }

  private readPendingCommentFocus(): PendingCommentFocus | null {
    try {
      const raw = sessionStorage.getItem(this.getPendingCommentFocusKey());
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<PendingCommentFocus>;
      if (!parsed.commentId || !parsed.pageUrl) return null;
      return {
        commentId: parsed.commentId,
        pageUrl: parsed.pageUrl,
      };
    } catch {
      return null;
    }
  }

  private clearPendingCommentFocus(): void {
    try {
      sessionStorage.removeItem(this.getPendingCommentFocusKey());
    } catch {
      // sessionStorage may be unavailable in restricted browser contexts.
    }
  }

  private focusPendingCommentIfNeeded(): void {
    const pending = this.readPendingCommentFocus();
    if (!pending) return;
    if (normalizePageUrl(pending.pageUrl) !== normalizePageUrl(this.pageUrl)) return;

    const comment = this.comments.find((item) => item.id === pending.commentId);
    if (!comment || !this.isCommentOnCurrentPage(comment)) return;

    this.clearPendingCommentFocus();
    this.defer(() => {
      if (this.isCommentOnCurrentPage(comment)) this.focusComment(comment);
    }, 250);
  }

  // ============================================
  // DRAWER
  // ============================================

  /**
   * Toggle the comment drawer
   */
  private toggleDrawer(): void {
    if (this.commentDrawer.isOpen()) {
      this.commentDrawer.close();
    } else {
      if (this.requiresAuthenticatedComments() && !this.authService.isAuthenticated()) {
        this.requestSignIn();
        return;
      }

      // Close other panels first
      this.disableComments();
      this.settingsPanel.close();
      this.commentDrawer.open(this.comments, (comment) => this.focusComment(comment), this.unavailableAnchors, this.uncertainRoutes);
    }
    this.updateToolbarState();
  }

  // ============================================
  // PUBLIC API
  // ============================================

  /**
   * Show a generic modal
   */
  public show(options: OverlayOptions = {}): void {
    if (!this.destroyed) this.modal.show(options);
  }

  /**
   * Close the modal
   */
  public close(): void {
    this.replayController.close();
    this.modal.close();
  }

  /**
   * Check if modal is open
   */
  public isOpen(): boolean {
    return this.modal.isOpen() || this.replayController.visible;
  }

  /** Explicit invalidation for host applications using programmatic animations. */
  public refreshPositions(): void {
    if (!this.destroyed) this.layoutTracker.schedule(true);
  }

  private getAttachmentScope(): string {
    const { mode, baseUrl, projectId, repo, branch } = this.commentConfig;
    return JSON.stringify([mode, baseUrl, projectId, repo, branch]);
  }

  public configureScreenshots(config: ScreenshotConfig): void {
    if (this.destroyed) return;
    this.commentEditor.close();
    this.commentLayer.removePreviewPin();
    this.modal.destroy();
    this.screenshotsEnabled = config.enabled;
    this.screenshotRendererUrl = config.rendererUrl;
    if (!config.enabled) this.screenshotStore.close();
  }

  public configureReplay(config: ReplayConfig): void {
    if (this.destroyed) return;
    this.pendingReplay = undefined;
    this.commentEditor.close();
    this.commentLayer.removePreviewPin();
    this.modal.destroy();
    this.replayController.configure(config);
    if (!config.enabled) this.replayStore.close();
  }

  public async startReplayRecording(options?: ReplayRecordingOptions): Promise<void> {
    if (!this.destroyed) await this.replayController.start(options);
  }

  public async stopReplayRecording(): Promise<ReplayDraft | undefined> {
    return this.destroyed ? undefined : this.replayController.stop();
  }

  public getReplayDraft(): ReplayDraft | undefined { return this.replayController.getDraft(); }
  public showReplay(): void { if (!this.destroyed) this.replayController.open(); }
  public discardReplay(): void { if (!this.destroyed) this.replayController.clear(); }

  private defer(callback: () => void, delay: number): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      if (!this.destroyed) callback();
    }, delay);
    this.timers.add(timer);
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.pendingReplay = undefined;
    this.replayController.clear();
    this.commentLoadId++;
    this.layoutTracker.destroy();
    this.stopWatchingUrl();
    this.commentService.destroy();
    this.screenshotStore.close();
    this.replayStore.close();
    this.anchorResolver.clear();
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    document.removeEventListener("click", this.handleCommentClick, true);
    document.removeEventListener("keydown", this.handleEscape);
    this.disableComments();
    this.modal.destroy();
    this.shadowHost.remove();
    this.comments = [];
    this.pageComments = [];
  }
}
