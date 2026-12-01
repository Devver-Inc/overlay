/** Event-driven layout tracking. Animation frames run only while needed. */
export class LayoutTracker {
  private active = false;
  private frame = 0;
  private anchorsDirty = false;
  private animationsDirty = true;
  private animations: Animation[] = [];
  private targets = new Set<Element>();
  private observed = new Set<Element>();
  private readonly mutationObserver: MutationObserver;
  private readonly resizeObserver: ResizeObserver | undefined;
  private readonly host: Element;
  private readonly render: (anchorsDirty: boolean) => void;

  constructor(host: Element, render: (anchorsDirty: boolean) => void) {
    this.host = host;
    this.render = render;
    this.mutationObserver = new MutationObserver((records) => {
      if (records.some((record) => record.target !== host && !host.contains(record.target))) {
        this.schedule(true);
      }
    });
    this.resizeObserver = typeof ResizeObserver === "undefined"
      ? undefined : new ResizeObserver(() => this.schedule());
    void document.fonts?.ready.then(() => this.schedule());
  }

  private readonly onGeometry = (): void => this.schedule();
  private readonly onAnimation = (event: Event): void => {
    if (event.target === this.host || this.host.contains(event.target as Node)) return;
    this.animationsDirty = true;
    this.schedule();
  };
  private readonly onVisibility = (): void => {
    if (document.hidden) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    } else {
      this.schedule(true);
    }
  };

  public setActive(active: boolean): void {
    if (active === this.active) return;
    this.active = active;
    if (active) {
      this.mutationObserver.observe(document.body, {
        subtree: true, childList: true, attributes: true, characterData: true,
      });
      this.mutationObserver.observe(document.head, {
        subtree: true, childList: true, attributes: true, characterData: true,
      });
      window.addEventListener("scroll", this.onGeometry, { capture: true, passive: true });
      window.addEventListener("resize", this.onGeometry, { passive: true });
      document.addEventListener("load", this.onGeometry, true);
      document.addEventListener("visibilitychange", this.onVisibility);
      document.fonts?.addEventListener("loadingdone", this.onGeometry);
      for (const event of ["transitionrun", "transitionend", "transitioncancel", "animationstart", "animationend", "animationcancel"]) {
        document.addEventListener(event, this.onAnimation, true);
      }
      this.observe(new Set([document.body, document.documentElement]));
      this.schedule(true);
    } else {
      this.mutationObserver.disconnect();
      this.resizeObserver?.disconnect();
      this.observed.clear();
      this.targets.clear();
      this.animations = [];
      cancelAnimationFrame(this.frame);
      this.frame = 0;
      window.removeEventListener("scroll", this.onGeometry, true);
      window.removeEventListener("resize", this.onGeometry);
      document.removeEventListener("load", this.onGeometry, true);
      document.removeEventListener("visibilitychange", this.onVisibility);
      document.fonts?.removeEventListener("loadingdone", this.onGeometry);
      for (const event of ["transitionrun", "transitionend", "transitioncancel", "animationstart", "animationend", "animationcancel"]) {
        document.removeEventListener(event, this.onAnimation, true);
      }
    }
  }

  public setTargets(targets: Set<Element>): void {
    if (targets.size === this.targets.size && [...targets].every((target) => this.targets.has(target))) return;
    this.targets = new Set(targets);
    this.animationsDirty = true;
    const observed = new Set<Element>([document.body, document.documentElement]);
    for (const target of targets) {
      observed.add(target);
      if (target.parentElement) observed.add(target.parentElement);
    }
    this.observe(observed);
  }

  private observe(targets: Set<Element>): void {
    if (!this.active) return;
    for (const target of this.observed) {
      if (!targets.has(target)) this.resizeObserver?.unobserve(target);
    }
    for (const target of targets) {
      if (!this.observed.has(target)) this.resizeObserver?.observe(target);
    }
    this.observed = targets;
  }

  public schedule(anchorsDirty = false): void {
    this.anchorsDirty ||= anchorsDirty;
    this.animationsDirty ||= anchorsDirty;
    if (!this.active || document.hidden || this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      const dirty = this.anchorsDirty;
      this.anchorsDirty = false;
      this.render(dirty);
      if (this.animationsDirty) {
        this.animationsDirty = false;
        this.animations = (document.getAnimations?.() ?? []).filter((animation) => this.affectsAnchors(animation));
      }
      this.animations = this.animations.filter((animation) => animation.playState === "running" || animation.pending);
      if (this.animations.length) this.schedule();
    });
  }

  private affectsAnchors(animation: Animation): boolean {
    if (!(animation.effect instanceof KeyframeEffect)) return false;
    const target = animation.effect.target;
    if (!(target instanceof Element) || target === this.host || this.host.contains(target)) return false;
    const properties = animation.effect.getKeyframes().flatMap((keyframe) => Object.keys(keyframe))
      .filter((property) => !["offset", "computedOffset", "easing", "composite"].includes(property));
    const geometry = properties.filter((property) => /^(transform|translate|rotate|scale|offset|width|height|inlineSize|blockSize|min|max|margin|padding|border.*Width|top|left|right|bottom|inset|font|lineHeight|grid|flex|gap|display|position|order)/.test(property));
    if (!geometry.length) return false;
    const transformsOnly = geometry.every((property) => /^(transform|translate|rotate|scale|offset)/.test(property));
    return !transformsOnly || [...this.targets].some((anchor) => target.contains(anchor));
  }

  public destroy(): void {
    this.setActive(false);
  }
}
