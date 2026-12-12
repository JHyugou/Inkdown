import { ICONS, type IconName } from './icons';

export type Child = Node | string | number | null | undefined | false | Child[];
export type Attrs = Record<string, unknown>;

const PROPS = new Set([
  'value', 'checked', 'disabled', 'selected', 'type', 'title', 'tabIndex',
  'placeholder', 'spellcheck', 'readOnly', 'name', 'href', 'target', 'rel',
  'id', 'textContent', 'innerHTML', 'colSpan', 'rowSpan', 'htmlFor',
]);

/** Tiny hyperscript helper: h('div', { class: 'x', onclick: fn }, child, ...) */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: Attrs | null,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [key, value] of Object.entries(attrs)) {
      if (value == null || value === false) continue;
      if (key === 'class') el.className = String(value);
      else if (key === 'style' && typeof value === 'object') {
        for (const [prop, val] of Object.entries(value as Record<string, string>)) {
          if (prop.startsWith('--')) el.style.setProperty(prop, val);
          else (el.style as unknown as Record<string, string>)[prop] = val;
        }
      } else if (key === 'dataset' && typeof value === 'object') {
        Object.assign(el.dataset, value as Record<string, string>);
      } else if (key.startsWith('on') && typeof value === 'function') {
        el.addEventListener(key.slice(2), value as EventListener);
      } else if (PROPS.has(key)) {
        (el as unknown as Record<string, unknown>)[key] = value;
      } else {
        el.setAttribute(key, value === true ? '' : String(value));
      }
    }
  }
  append(el, children);
  return el;
}

export function append(parent: Element, children: Child[]): void {
  for (const child of children) {
    if (child == null || child === false) continue;
    if (Array.isArray(child)) {
      append(parent, child);
      continue;
    }
    parent.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

/** Build an inline SVG icon from the icon set. */
export function icon(name: IconName, cls = 'ico'): SVGSVGElement {
  const tpl = document.createElement('template');
  tpl.innerHTML =
    '<svg class="' + cls + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    (ICONS[name] ?? '') +
    '</svg>';
  return tpl.content.firstElementChild as SVGSVGElement;
}

/** Replace the children of an element in one go. */
export function fill(parent: Element, ...children: Child[]): void {
  parent.replaceChildren();
  append(parent, children);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

export function debounce<T extends (...args: never[]) => void>(
  fn: T,
  wait: number,
): T & { cancel(): void } {
  let timer = 0;
  const wrapped = ((...args: Parameters<T>) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fn(...args), wait);
  }) as T & { cancel(): void };
  wrapped.cancel = () => window.clearTimeout(timer);
  return wrapped;
}
