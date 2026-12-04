/**
 * Small DOM helpers shared by every client script. Everything builds nodes with createElement /
 * createElementNS and sets text with textContent: no innerHTML anywhere, so user-typed text can
 * never become markup. Styles are only set through the CSSOM (el.style.x), which the
 * Content-Security-Policy allows, never through style="" attributes in HTML.
 */

export const SVG_NS = 'http://www.w3.org/2000/svg';

type Attrs = Readonly<Record<string, string | number | boolean | null | undefined>>;
type Child = Node | string | number | null | undefined | false;

function applyAttrs(node: Element, attrs: Attrs | undefined): void {
  if (!attrs) return;
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'style') throw new Error('Use el.style (CSSOM), not a style attribute.');
    node.setAttribute(k, v === true ? '' : String(v));
  }
}

function append(node: Node, children: readonly Child[]): void {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
}

/** Creates an HTML element. `class` and other attributes go in `attrs`; strings become text nodes. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: Attrs, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  applyAttrs(node, attrs);
  append(node, children);
  return node;
}

/** Creates an SVG element. */
export function s<K extends keyof SVGElementTagNameMap>(tag: K, attrs?: Attrs, ...children: Child[]): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  applyAttrs(node, attrs);
  append(node, children);
  return node;
}

export function clear(node: Node): void {
  while (node.firstChild) node.removeChild(node.firstChild);
}

export function $(selector: string, root: ParentNode = document): HTMLElement | null {
  return root.querySelector<HTMLElement>(selector);
}

export function must<T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T {
  const node = root.querySelector<T>(selector);
  if (!node) throw new Error(`Missing element: ${selector}`);
  return node;
}

export function $$<T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T[] {
  return Array.from(root.querySelectorAll<T>(selector));
}

/** Reads a <script type="application/json" id="…"> data block rendered by the page. */
export function readJson<T>(id: string): T {
  const node = document.getElementById(id);
  if (!node || !node.textContent) throw new Error(`Missing data block #${id}`);
  return JSON.parse(node.textContent) as T;
}

/** Replaces `{name}` placeholders (same rules as src/lib/i18n fmt). */
export function fmt(template: string, vars: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key: string) => (Object.hasOwn(vars, key) ? String(vars[key]) : match));
}

export function pageLang(): string {
  return document.documentElement.lang || 'en';
}

export function isRtl(): boolean {
  return document.documentElement.dir === 'rtl';
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Polite live-region announcer with debounce, so dragging a slider or typing does not flood
 * screen readers. Each instrument owns one region (an element with class "live-region").
 */
export function announcer(region: HTMLElement, delay = 600): (message: string) => void {
  let timer = 0;
  return (message: string) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      region.textContent = '';
      // A fresh text node after a short gap makes repeated identical messages audible.
      window.setTimeout(() => {
        region.textContent = message;
      }, 30);
    }, delay);
  };
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Triggers a download of a generated text file (CSV/JSON) without any network request. */
export function downloadText(filename: string, mime: string, text: string): void {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function debounce<A extends unknown[]>(fn: (...args: A) => void, wait: number): (...args: A) => void {
  let timer = 0;
  return (...args: A) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fn(...args), wait);
  };
}

/**
 * Resolves a CSS colour token (including light-dark() values) to a concrete colour string for
 * canvas drawing. Custom properties holding light-dark() are not resolved by getPropertyValue,
 * so the value is applied to a hidden probe element and read back through getComputedStyle.
 */
export function cssColor(token: string, scope: Element = document.documentElement): string {
  const probe = document.createElement('span');
  probe.className = 'visually-hidden';
  probe.setAttribute('aria-hidden', 'true');
  probe.style.color = `var(${token})`;
  scope.appendChild(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return color;
}

/** Calls `fn` whenever the effective colour scheme may have changed (theme toggle or OS setting). */
export function onThemeChange(fn: () => void): void {
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  mq.addEventListener('change', fn);
  new MutationObserver(fn).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}

/** Number formatting in the page locale (Gregorian calendar pinned in dates elsewhere). */
export function numberFormat(opts: Intl.NumberFormatOptions = {}): Intl.NumberFormat {
  return new Intl.NumberFormat(document.documentElement.dataset.intl || pageLang(), opts);
}

/** Clamp helper for numeric inputs: returns `fallback` for NaN. */
export function clampNumber(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}
