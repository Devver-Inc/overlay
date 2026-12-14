import type { ReplayEvent } from "./types";

type Data = Record<string, unknown>;
const object = (value: unknown): Data => value && typeof value === "object" && !Array.isArray(value) ? value as Data : {};
const number = (value: unknown): number => typeof value === "number" && Number.isFinite(value) ? Math.max(-1_000_000, Math.min(1_000_000, value)) : 0;
const list = (value: unknown): unknown[] => {
  if (!Array.isArray(value)) return [];
  if (value.length > 20_000) throw new Error("Cette séquence dépasse les limites du lecteur.");
  return value;
};
const masked = (value: unknown): string => typeof value === "string" ? value.replace(/\S/g, "•").slice(0, 100_000) : "";
const text = (value: unknown): string => typeof value === "string" ? value.slice(0, 100_000) : "";
const OMIT = new Set(["script", "noscript", "meta", "base"]);
const BLOCK = new Set(["iframe", "frame", "canvas", "img", "picture", "audio", "video", "object", "embed", "foreignobject", "image", "use"]);
const BOOL = new Set(["hidden", "disabled", "checked", "selected", "open", "readonly", "multiple", "required"]);
const TAGS = new Set("html head body style link main section article aside nav header footer div span p h1 h2 h3 h4 h5 h6 button input textarea select option optgroup label form fieldset legend output details summary dialog a ul ol li dl dt dd table thead tbody tfoot tr td th caption colgroup col br hr pre code strong em b i u s small sup sub svg g rect path circle ellipse line polyline polygon text tspan defs clippath mask title".split(" "));
const CSS_WORDS = new Set("auto none normal block inline inline-block flex inline-flex grid inline-grid table table-row table-cell contents hidden visible scroll clip inherit initial unset revert border-box content-box relative absolute fixed sticky static left right top bottom center start end stretch baseline space-between space-around space-evenly row column row-reverse column-reverse wrap nowrap wrap-reverse solid dashed dotted double inset outset collapse separate transparent currentcolor black white red green blue gray grey orange yellow purple pink teal navy silver bold bolder lighter italic oblique underline line-through uppercase lowercase capitalize ellipsis break-word break-all anywhere pre pre-wrap pre-line medium thin thick small large smaller larger sans-serif serif monospace system-ui rgb rgba hsl hsla calc min max clamp translate translatex translatey translate3d scale scalex scaley rotate skew matrix px em rem vh vw dvh dvw vmin vmax fr deg e n even odd not is where has hover focus focus-visible focus-within active disabled checked first-child last-child only-child nth-child nth-of-type first-of-type last-of-type root empty open".split(" "));
const CSS_PROPERTIES = /^(?:(?:min-|max-)?(?:width|height)|(?:margin|padding|border)(?:-(?:top|right|bottom|left|width|style|color|radius))?|background(?:-color)?|color|display|visibility|opacity|position|top|left|right|bottom|inset|z-index|box-sizing|overflow(?:-[xy])?|gap|row-gap|column-gap|flex(?:-\w+)?|grid(?:-\w+)?|align-\w+|justify-\w+|order|float|clear|transform(?:-origin)?|font(?:-size|-weight|-style)?|line-height|text-align|text-decoration(?:-\w+)?|white-space|word-break|overflow-wrap|vertical-align|box-shadow|outline(?:-\w+)?)$/;

/** The retained stream uses an allowlist, opaque CSS identities and no URLs. */
export class ReplayPrivacy {
  private readonly names = new Map<string, string>();
  private readonly excluded = new Set<number>();
  private readonly styles = new Set<number>();
  private readonly kept = new Set<number>();
  private readonly parents = new Map<number, number>();
  private readonly protectedText = new Set<number>();
  private count = 0;
  private nodes = 0;
  private readonly preserveNames: boolean;
  private readonly externalExclude: (id: number) => boolean;
  private readonly maskTexts: boolean;
  private readonly maskInputs: boolean;
  constructor(preserveNames = false, externalExclude: (id: number) => boolean = () => false, maskTexts = true, maskInputs = true) {
    this.preserveNames = preserveNames; this.externalExclude = externalExclude; this.maskTexts = maskTexts; this.maskInputs = maskInputs;
  }
  private isExcluded(id: number): boolean { return this.excluded.has(id) || this.externalExclude(id); }

  public clear(): void { this.names.clear(); this.excluded.clear(); this.styles.clear(); this.kept.clear(); this.parents.clear(); this.protectedText.clear(); }

  private protectEditable(id: number, tag: string, attributes: Data): void {
    if (!this.maskInputs) return;
    if (["input", "textarea", "select", "option"].includes(tag) ||
      "contenteditable" in attributes && attributes.contenteditable !== null && String(attributes.contenteditable).toLowerCase() !== "false" ||
      String(attributes.class ?? "").split(/\s+/).includes("rr-mask")) this.protectedText.add(id);
  }

  /** Register the entire batch first: rrweb additions may list children before parents. */
  private register(nodes: {node: unknown; parentId?: number}[]): void {
    if (this.maskTexts || !this.maskInputs) return;
    let count = 0;
    const visit = (value: unknown, parentId?: number, depth = 0): void => {
      if (++count > 20_000 || depth > 128) throw new Error("Cette page est trop volumineuse pour le replay.");
      const raw = object(value), id = number(raw.id);
      if (parentId !== undefined) this.parents.set(id, parentId);
      this.protectEditable(id, String(raw.tagName ?? "").toLowerCase(), object(raw.attributes));
      for (const child of list(raw.childNodes)) visit(child, id, depth + 1);
    };
    for (const item of nodes) visit(item.node, item.parentId);
  }

  private pageText(value: unknown, id?: number): string {
    if (this.maskTexts) return masked(value);
    if (!this.maskInputs) return text(value);
    for (let depth = 0; id !== undefined && depth <= 128; depth++, id = this.parents.get(id)) {
      if (this.protectedText.has(id)) return masked(value);
    }
    return id === undefined ? text(value) : masked(value);
  }

  private identity(value: string, prefix: string): string {
    if (this.preserveNames && new RegExp(`^dv-${prefix}\\d{1,6}$`).test(value)) return value;
    const key = prefix + value;
    let name = this.names.get(key);
    if (!name) {
      if (this.names.size >= 20_000) throw new Error("Cette page contient trop d’identifiants pour le prototype.");
      name = `dv-${prefix}${++this.count}`; this.names.set(key, name);
    }
    return name;
  }

  private declarations(value: string): string {
    const style = document.createElement("span").style;
    style.cssText = value.slice(0, 300_000);
    const safe: string[] = [];
    for (const property of style) {
      const content = style.getPropertyValue(property);
      const allowed = CSS_PROPERTIES.test(property) || /^(?:border-(?:top|right|bottom|left)-(?:width|style|color)|border-(?:top|bottom)-(?:left|right)-radius|font-family|letter-spacing)$/.test(property);
      if (!allowed || /[\\'"@]|url\s*\(|image|expression|var\s*\(|attr\s*\(/i.test(content)) continue;
      const words = content.replace(/#[a-f\d]{3,8}\b/gi, "").match(/[a-z_][a-z\d_-]*/gi) ?? [];
      if (words.some(word => !CSS_WORDS.has(word.toLowerCase()))) continue;
      safe.push(`${property}:${content}${style.getPropertyPriority(property) ? "!important" : ""}`);
    }
    return safe.join(";");
  }

  private css(value: string): string {
    const sheet = new CSSStyleSheet();
    try { sheet.replaceSync(value.slice(0, 500_000)); } catch { return ""; }
    const rules = (items: CSSRuleList, depth = 0): string => {
      if (depth > 8) return "";
      return [...items].slice(0, 3000).map(rule => {
        if (rule instanceof CSSStyleRule) {
          let selector = rule.selectorText;
          if (/[\\'"=]/.test(selector) || [...selector.matchAll(/\[([^\]]+)\]/g)].some(match => !BOOL.has(match[1]))) return "";
          const words = selector.replace(/[.#][\w-]+/g, "").match(/[a-z_][a-z\d_-]*/gi) ?? [];
          if (words.some(word => !TAGS.has(word.toLowerCase()) && !CSS_WORDS.has(word.toLowerCase()) && !BOOL.has(word.toLowerCase()))) return "";
          selector = selector.replace(/([.#])([\w-]+)/g, (_, symbol: string, name: string) => symbol + this.identity(name, symbol === "." ? "c" : "i"));
          return `${selector}{${this.declarations(rule.style.cssText)}}`;
        }
        if (rule instanceof CSSMediaRule && /^[\s():\d.pxemr-]*(?:(?:min|max)-(?:width|height))?[\s():\d.pxemr-]*$/i.test(rule.conditionText)) return `@media ${rule.conditionText}{${rules(rule.cssRules, depth + 1)}}`;
        return "";
      }).join("");
    };
    return rules(sheet.cssRules);
  }

  private attributes(value: unknown): Data {
    const safe: Data = Object.create(null);
    for (const [name, content] of Object.entries(object(value))) {
      if (name === "id" && typeof content === "string") safe.id = this.identity(content, "i");
      else if (name === "class" && typeof content === "string") safe.class = content.split(/\s+/).filter(Boolean).slice(0, 100).map(token => this.identity(token, "c")).join(" ");
      else if (name === "style" && typeof content === "string") safe.style = this.declarations(content);
      else if (name === "_cssText" && typeof content === "string") safe._cssText = this.css(content);
      else if (name === "value") safe.value = content === null ? null : this.maskInputs ? content ? "••••" : "" : text(content);
      else if (["title", "aria-label", "aria-description", "placeholder"].includes(name)) safe[name] = content === null ? null : this.pageText(content);
      else if (BOOL.has(name)) safe[name] = content === null ? null : content === false ? false : "";
      else if (["type", "rr_open_mode"].includes(name) && typeof content === "string" && /^(text|password|email|number|checkbox|radio|submit|button|hidden|search|tel|url|date|range|modal|non-modal)$/.test(content)) safe[name] = content;
      else if (["width", "height", "rr_width", "rr_height", "rr_scrollLeft", "rr_scrollTop", "colspan", "rowspan", "x", "y", "cx", "cy", "r", "rx", "ry"].includes(name) && /^-?\d+(?:\.\d+)?(?:px|%)?$/.test(String(content))) safe[name] = content;
      else if (["viewBox", "points"].includes(name) && typeof content === "string" && content.trim().split(/[ ,]+/).length <= 1000 && content.trim().split(/[ ,]+/).every(part => part && Number.isFinite(Number(part)))) safe[name] = content;
      else if (["fill", "stroke"].includes(name) && typeof content === "string") {
        const color = document.createElement("span").style;
        color.color = content;
        if (content === "none" || color.color && !/var\(|url\(|[\\'"]/i.test(color.color)) safe[name] = content === "none" ? "none" : color.color;
      }
      else if (["aria-hidden", "aria-expanded", "aria-checked"].includes(name) && ["true", "false"].includes(String(content))) safe[name] = content;
      else if (content === null && ["id", "class", "style"].includes(name)) safe[name] = null;
    }
    return safe;
  }

  private node(value: unknown, depth = 0): Data | undefined {
    if (++this.nodes > 20_000 || depth > 128) throw new Error("Cette page est trop volumineuse pour le prototype de replay.");
    const raw = object(value), id = number(raw.id), type = number(raw.type);
    const tag = typeof raw.tagName === "string" ? raw.tagName.toLowerCase() : "div";
    const attributes = object(raw.attributes);
    if (this.externalExclude(id) || OMIT.has(tag) || String(attributes.class ?? "").split(/\s+/).includes("devver-replay-excluded")) { this.excluded.add(id); return undefined; }
    this.kept.add(id);
    if ("rr_width" in attributes && "rr_height" in attributes) this.excluded.add(id);
    if (type === 1) return { type, id, name: "html", publicId: "", systemId: "" };
    if (type === 3) {
      if (raw.isStyle) { this.styles.add(id); return { type, id, textContent: this.css(String(raw.textContent ?? "")), isStyle: true }; }
      return { type, id, textContent: this.pageText(raw.textContent, id) };
    }
    if (type === 4 || type === 5) return { type: 5, id, textContent: "" };
    if (type !== 0 && type !== 2) throw new Error("Nœud de replay non pris en charge.");
    const blocked = BLOCK.has(tag) || "rr_width" in attributes && "rr_height" in attributes;
    if (tag === "link" && !attributes._cssText) { this.excluded.add(id); return undefined; }
    const safe: Data = { type, id, childNodes: blocked ? [] : list(raw.childNodes).map(child => this.node(child, depth + 1)).filter(Boolean) };
    if (raw.isShadow) safe.isShadow = true;
    if (raw.isShadowHost) safe.isShadowHost = true;
    if (type === 2) {
      safe.tagName = blocked ? "div" : tag === "link" ? "style" : TAGS.has(tag) ? tag : "div";
      safe.attributes = this.attributes(attributes);
      if (raw.isSVG && !blocked) safe.isSVG = true;
    }
    return safe;
  }

  public event(value: unknown): ReplayEvent | undefined {
    const raw = object(value), data = object(raw.data);
    const event: ReplayEvent = { type: number(raw.type), timestamp: typeof raw.timestamp === "number" ? raw.timestamp : 0, data: {} };
    if (!Number.isFinite(event.timestamp)) throw new Error("Horodatage de replay invalide.");
    if (event.type === 4) event.data = { href: "about:blank", width: number(data.width), height: number(data.height) };
    else if (event.type === 2) {
      this.nodes = 0;
      this.register([{node: data.node}]);
      event.data = { node: this.node(data.node), initialOffset: { left: number(object(data.initialOffset).left), top: number(object(data.initialOffset).top) } };
    } else if (event.type === 0 || event.type === 1) event.data = {};
    else if (event.type === 5) {
      if (data.tag !== "devver-route" && data.tag !== "devver-stop") return;
      event.data = { tag: data.tag, payload: { index: number(object(data.payload).index) } };
    } else if (event.type === 3) {
      const source = number(data.source), id = number(data.id);
      if (this.isExcluded(id)) return;
      if (source === 0) {
        this.nodes = 0;
        const rawAdds = list(data.adds).map(value => object(value));
        this.register(rawAdds.map(item => ({node: item.node, parentId: number(item.parentId)})));
        for (const item of list(data.attributes).map(value => object(value))) this.protectEditable(number(item.id), "", object(item.attributes));
        const additions = rawAdds.map(item => {
          return {id: number(object(item.node).id), parentId: number(item.parentId), nextId: item.nextId === null ? null : number(item.nextId), node: this.node(item.node)};
        });
        // A removed/blocked parent may not be present in the rebuilt tree.
        // Propagate exclusions through every newly added descendant first.
        const children = new Map<number, typeof additions>();
        for (const addition of additions) {
          const siblings = children.get(addition.parentId);
          if (siblings) siblings.push(addition); else children.set(addition.parentId, [addition]);
        }
        const queue = additions.filter(addition => this.isExcluded(addition.parentId) || this.isExcluded(addition.id));
        const visited = new Set<number>();
        for (let index = 0; index < queue.length; index++) {
          const childId = queue[index].id;
          if (visited.has(childId)) continue;
          visited.add(childId); this.excluded.add(childId);
          queue.push(...(children.get(childId) ?? []));
        }
        event.data = {
          source,
          texts: list(data.texts).map(value => object(value)).filter(item => this.kept.has(number(item.id)) && !this.isExcluded(number(item.id))).map(item => ({id: number(item.id), value: this.styles.has(number(item.id)) ? this.css(String(item.value ?? "")) : this.pageText(item.value, number(item.id))})),
          attributes: list(data.attributes).map(value => object(value)).filter(item => this.kept.has(number(item.id)) && !this.isExcluded(number(item.id))).map(item => ({id: number(item.id), attributes: this.attributes(item.attributes)})),
          removes: list(data.removes).map(value => object(value)).filter(item => this.kept.has(number(item.id)) && !this.isExcluded(number(item.parentId))).map(item => ({id: number(item.id), parentId: number(item.parentId)})),
          adds: additions.filter(item => item.node && !this.isExcluded(item.parentId) && this.kept.has(item.parentId)).map(item => ({parentId: item.parentId, nextId: item.nextId === null || this.isExcluded(item.nextId) ? null : item.nextId, node: item.node})),
        };
        if ([event.data.texts, event.data.attributes, event.data.removes, event.data.adds].every(value => (value as unknown[]).length === 0)) return;
      } else if ([1, 6, 12].includes(source)) event.data = { source, positions: list(data.positions).map(value => object(value)).filter(item => this.kept.has(number(item.id)) && !this.isExcluded(number(item.id))).map(item => ({id: number(item.id), x: number(item.x), y: number(item.y), timeOffset: number(item.timeOffset)})) };
      else if (source === 2 && this.kept.has(id)) event.data = {source, id, type: number(data.type), x: number(data.x), y: number(data.y)};
      else if (source === 3 && this.kept.has(id)) event.data = {source, id, x: number(data.x), y: number(data.y)};
      else if (source === 4) event.data = {source, width: number(data.width), height: number(data.height)};
      else if (source === 5 && this.kept.has(id)) event.data = {source, id, text: this.maskInputs ? data.text ? "••••" : "" : text(data.text), isChecked: Boolean(data.isChecked)};
      else return;
    } else return;
    return event;
  }
}
