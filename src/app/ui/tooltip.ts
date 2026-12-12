import { clamp, fill, h } from '../dom';

/**
 * Custom tooltips.
 *
 * Elements opt in with data-tip (and optional data-keys="Ctrl+Shift+X").
 * Any stray native title attribute is converted on hover, so the browser's
 * own tooltip never appears.
 */

let tip: HTMLElement | null = null;
let target: HTMLElement | null = null;
let timer = 0;

function ensure(): HTMLElement {
  if (!tip) {
    tip = h('div', { class: 'tooltip', role: 'tooltip', id: 'tooltip' });
    document.body.append(tip);
  }
  return tip;
}

function hide(): void {
  window.clearTimeout(timer);
  target = null;
  tip?.classList.remove('is-on');
}

function place(el: HTMLElement): void {
  const t = ensure();
  const rect = el.getBoundingClientRect();
  const width = t.offsetWidth;
  const height = t.offsetHeight;
  const above = rect.top - height - 9;
  const y = above < 6 ? rect.bottom + 9 : above;
  const x = clamp(rect.left + rect.width / 2 - width / 2, 6, window.innerWidth - width - 6);
  t.style.setProperty('--tx', Math.round(x) + 'px');
  t.style.setProperty('--ty', Math.round(y) + 'px');
  t.dataset.side = above < 6 ? 'bottom' : 'top';
}

function show(el: HTMLElement): void {
  const text = el.dataset.tip;
  if (!text) return;
  const t = ensure();
  const keys = el.dataset.keys;
  fill(
    t,
    h('span', { class: 'tip-text', textContent: text }),
    keys
      ? h(
          'span',
          { class: 'tip-keys' },
          keys.split('+').map((key) => h('kbd', { textContent: key })),
        )
      : null,
  );
  t.classList.add('is-on');
  place(el);
  target = el;
}

function adopt(el: HTMLElement): void {
  const title = el.getAttribute('title');
  if (title) {
    if (!el.dataset.tip) el.dataset.tip = title;
    el.removeAttribute('title');
  }
}

function resolve(node: EventTarget | null): HTMLElement | null {
  if (!(node instanceof Element)) return null;
  const el = node.closest<HTMLElement>('[data-tip], [title]');
  if (el) adopt(el);
  return el?.dataset.tip ? el : null;
}

export function initTooltips(): void {
  document.addEventListener(
    'pointerover',
    (event) => {
      const el = resolve(event.target);
      if (!el || el === target) return;
      hide();
      const delay = tip?.classList.contains('is-on') ? 60 : 420;
    timer = window.setTimeout(() => { if (el.isConnected && el.matches(':hover')) show(el); }, delay);
    },
    true,
  );
  document.addEventListener(
    'pointerout',
    (event) => {
      const el = resolve(event.target);
      if (el && el === target) hide();
    },
    true,
  );
  document.addEventListener('pointerdown', hide, true);
  document.addEventListener(
    'focusin',
    (event) => {
      const el = resolve(event.target);
      if (el && el.matches(':focus-visible')) show(el);
    },
    true,
  );
  document.addEventListener('focusout', hide, true);
  window.addEventListener('scroll', hide, true);
  window.addEventListener('resize', hide);
  window.addEventListener('blur', hide);
}

export function hideTooltip(): void {
  hide();
}
