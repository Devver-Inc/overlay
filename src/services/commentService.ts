import type { CommentApiConfig, CommentInput, CommentItem } from "../types";
import { getPageUrl, normalizePageUrl } from "../core/globalScope";

// Shape returned by GET /api/v1/projects/:id/comments
interface GetCommentDto {
  id: string;
  content: string;
  author: { id: string; name: string } | null;
  repo: string | null;
  branch: string | null;
  position: {
    pageUrl: string;
    anchor: string;
    normX: number;
    normY: number;
    anchorOffsetX: number;
    anchorOffsetY: number;
  } | null;
  createdAt: string | Date;
}

// Shape of a paginated response from the backend
interface PaginatedResponse<T> {
  data: T[];
  totalCount?: number;
}

export class CommentApiAuthError extends Error {
  public readonly code: "auth_required" | "access_denied";

  constructor(
    code: "auth_required" | "access_denied",
    message: string,
  ) {
    super(message);
    this.name = "CommentApiAuthError";
    this.code = code;
  }
}

function mapDtoToCommentItem(dto: GetCommentDto): CommentItem {
  return {
    id: dto.id,
    text: dto.content,
    author: dto.author?.name ?? "Anonyme",
    createdAt: new Date(dto.createdAt).toISOString(),
    pageUrl: dto.position?.pageUrl ?? "",
    x: 0,
    y: 0,
    normX: dto.position?.normX,
    normY: dto.position?.normY,
    anchorSelector: dto.position?.anchor,
    anchorOffsetX: dto.position?.anchorOffsetX,
    anchorOffsetY: dto.position?.anchorOffsetY,
  };
}

export class CommentService {
  private pageUrl: string;
  private config: CommentApiConfig;
  private readonly localCache = new Map<string, CommentItem[]>();
  private routeBindings: Map<string, string> | undefined;
  private readonly onStorage = (event: StorageEvent): void => {
    if (!event.key || event.key.startsWith("devver-comments:") || event.key.startsWith("devver-comment-routes:")) {
      this.localCache.clear();
      this.routeBindings = undefined;
    }
  };

  constructor(config: CommentApiConfig = {}, pageUrl?: string) {
    this.pageUrl = pageUrl ?? getPageUrl();
    this.config = {
      mode: "local",
      ...config,
    };
    globalThis.addEventListener?.("storage", this.onStorage);
  }

  public updateConfig(config: CommentApiConfig): void {
    this.config = { ...this.config, ...config };
    this.routeBindings = undefined;
    this.localCache.clear();
  }

  public updatePageUrl(pageUrl: string): void {
    this.pageUrl = pageUrl;
  }

  private shouldUseApi(): boolean {
    return Boolean(
      this.config.mode === "api" &&
        this.config.baseUrl &&
        this.config.projectId
    );
  }

  public async fetchComments(): Promise<CommentItem[]> {
    const pageUrl = this.pageUrl;
    if (this.shouldUseApi()) {
      try {
        const { baseUrl, projectId, repo, branch } = this.config;
        const params = new URLSearchParams({ disablePagination: "true" });
        if (repo) params.set("repo", repo);
        if (branch) params.set("branch", branch);

        const url = `${baseUrl}/projects/${encodeURIComponent(projectId as string)}/comments?${params.toString()}`;
        const response = await fetch(url, {
          headers: await this.buildHeaders(),
        });

        if (!response.ok) {
          throw this.toApiError(response.status);
        }

        const data = (await response.json()) as PaginatedResponse<GetCommentDto>;
        return this.applyRouteBindings(data.data.map(mapDtoToCommentItem));
      } catch (error) {
        if (this.config.requiresAuth || error instanceof CommentApiAuthError) {
          throw error;
        }
        console.warn("[DevverOverlay] API fetch failed, falling back to local", error);
      }
    }

    // Older versions stripped hash-router paths. Keep those comments accessible
    // without guessing which route originally contained them.
    const documentUrl = pageUrl.split("#")[0];
    const legacy = documentUrl === pageUrl ? [] : this.readLocal(documentUrl);
    const comments = new Map(legacy.map((comment) => [comment.id, comment]));
    for (const comment of this.readLocal(pageUrl)) comments.set(comment.id, comment);
    return this.applyRouteBindings([...comments.values()]);
  }

  private get routeBindingsKey(): string {
    const { mode, baseUrl, projectId, repo, branch } = this.config;
    return `devver-comment-routes:${JSON.stringify([mode, baseUrl, projectId, repo, branch])}`;
  }

  private getRouteBindings(): Map<string, string> {
    if (!this.routeBindings) {
      try {
        const parsed: unknown = JSON.parse(localStorage.getItem(this.routeBindingsKey) ?? "[]");
        this.routeBindings = new Map(Array.isArray(parsed) ? parsed.filter(
          (entry): entry is [string, string] => Array.isArray(entry) && entry.length === 2 &&
            typeof entry[0] === "string" && typeof entry[1] === "string",
        ) : []);
      } catch {
        this.routeBindings = new Map();
      }
    }
    return this.routeBindings;
  }

  private applyRouteBindings(comments: CommentItem[]): CommentItem[] {
    const bindings = this.getRouteBindings();
    return comments.map((comment) => {
      const pageUrl = bindings.get(comment.id);
      return pageUrl ? { ...comment, pageUrl } : comment;
    });
  }

  /** A browser preference; the backend currently has no position-update API. */
  public bindCommentToPage(comment: CommentItem, pageUrl: string): CommentItem {
    const bindings = new Map(this.getRouteBindings());
    bindings.set(comment.id, normalizePageUrl(pageUrl));
    localStorage.setItem(this.routeBindingsKey, JSON.stringify([...bindings]));
    this.routeBindings = bindings;
    return { ...comment, pageUrl: normalizePageUrl(pageUrl) };
  }

  public destroy(): void {
    globalThis.removeEventListener?.("storage", this.onStorage);
    this.localCache.clear();
    this.routeBindings = undefined;
  }

  public async createComment(input: CommentInput, authorName?: string, guestEmail?: string): Promise<CommentItem> {
    if (this.shouldUseApi()) {
      try {
        const { baseUrl, projectId, repo, branch } = this.config;
        const resolvedEmail = guestEmail ?? this.config.guestEmail;

        const body: Record<string, unknown> = {
          content: input.text,
          ...(repo && { repo }),
          ...(branch && { branch }),
          ...(resolvedEmail && { guestEmail: resolvedEmail }),
        };

        if (
          input.anchorSelector !== undefined &&
          input.normX !== undefined &&
          input.normY !== undefined &&
          input.anchorOffsetX !== undefined &&
          input.anchorOffsetY !== undefined
        ) {
          body.position = {
            pageUrl: input.pageUrl,
            anchor: input.anchorSelector,
            normX: input.normX,
            normY: input.normY,
            anchorOffsetX: input.anchorOffsetX,
            anchorOffsetY: input.anchorOffsetY,
          };
        }

        const url = `${baseUrl}/projects/${encodeURIComponent(projectId as string)}/comments`;
        const response = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(await this.buildHeaders()),
          },
          body: JSON.stringify(body),
        });

        if (!response.ok) {
          throw this.toApiError(response.status);
        }

        const dto = (await response.json()) as GetCommentDto;
        return mapDtoToCommentItem(dto);
      } catch (error) {
        if (this.config.requiresAuth || error instanceof CommentApiAuthError) {
          throw error;
        }
        console.warn("[DevverOverlay] API save failed, using local storage", error);
      }
    }

    const comment: CommentItem = {
      ...input,
      id: this.generateId(),
      createdAt: new Date().toISOString(),
      author: authorName || "Anonyme",
    };

    const current = this.readLocal(input.pageUrl);
    this.writeLocal(input.pageUrl, [...current, comment]);
    return comment;
  }

  private async buildHeaders(): Promise<Record<string, string>> {
    const headers: Record<string, string> = {};
    const token =
      this.config.authToken ?? (await this.config.authTokenProvider?.());

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    } else if (this.config.requiresAuth) {
      throw new CommentApiAuthError(
        "auth_required",
        "Authentication is required to access comments",
      );
    }
    return headers;
  }

  private toApiError(status: number): Error {
    if (status === 401) {
      return new CommentApiAuthError(
        "auth_required",
        "Authentication is required to access comments",
      );
    }
    if (status === 403) {
      return new CommentApiAuthError(
        "access_denied",
        "You do not have access to these comments",
      );
    }

    return new Error(`API error ${status}`);
  }

  private readLocal(pageUrl: string): CommentItem[] {
    const cached = this.localCache.get(pageUrl);
    if (cached) return cached;
    try {
      const raw = localStorage.getItem(`devver-comments:${pageUrl}`);
      if (!raw) {
        this.localCache.set(pageUrl, []);
        return [];
      }
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return [];
      const comments = (parsed as CommentItem[]).filter((comment) =>
        comment && typeof comment.id === "string" && typeof comment.text === "string" && typeof comment.pageUrl === "string",
      );
      this.localCache.set(pageUrl, comments);
      return comments;
    } catch (error) {
      console.warn("[DevverOverlay] Unable to read local comments", error);
      return [];
    }
  }

  private writeLocal(pageUrl: string, comments: CommentItem[]): void {
    try {
      localStorage.setItem(`devver-comments:${pageUrl}`, JSON.stringify(comments));
      this.localCache.set(pageUrl, comments);
    } catch (error) {
      console.warn("[DevverOverlay] Unable to persist local comments", error);
      throw new Error("Le commentaire n’a pas pu être enregistré localement.");
    }
  }

  private generateId(): string {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
      return crypto.randomUUID();
    }
    return `devver-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }
}
