import { clamp, h, icon } from '../dom';
import type { IconName } from '../icons';
import { enter, exit } from '../motion';

/* ------------------------------------------------------------------ */
/* Floating layer: popovers, menus, context menus                      */
/* ------------------------------------------------------------------ */

export interface MenuEntry {
  label?: string;
  icon?: IconName;
  keys?: string;
  onSelect?: () => void;
  danger?: boolean;
  disabled?: boolean;
  checked?: boolean;
  separator?: boolean;
}

export interface Floating {
  el: HTMLElement;
  close(): void;
}

interface Active extends Floating {
  anchor: HTMLElement | null;
  onClose?: () => void;
}

let active: Active | null = null;

function layer(): HTMLElement {
  let el = document.getElementById('layer-popovers');
  if (!el) {
    el = h('div', { id: 'layer-popovers', class: 'layer' });
    document.body.append(el);
  }
  return el;
}

export function closeFloating(): void {
  active?.close();
}

function float(
  content: HTMLElement,
  rect: { left: number; top: number; right: number; bottom: number; width: number; height: number },
  opts: {
    align?: 'start' | 'center' | 'end';
    side?: 'bottom' | 'top';
    className?: string;
    anchor?: HTMLElement | null;
    onClose?: () => void;
    origin?: { x: number; y: number };
  },
): Floating {
  active?.close();

  const el = h('div', { class: 'popover' + (opts.className ? ' ' + opts.className : '') }, content);
  layer().append(el);

  const align = opts.align ?? 'center';
  const width = el.offsetWidth;
  const height = el.offsetHeight;
  const gap = 8;
  let x = align === 'start' ? rect.left : align === 'end' ? rect.right - width : rect.left + rect.width / 2 - width / 2;
  let y = opts.side === 'top' ? rect.top - height - gap : rect.bottom + gap;
  if (opts.origin) {
    x = opts.origin.x;
    y = opts.origin.y;
  }
  x = clamp(x, 8, window.innerWidth - width - 8);
  y = clamp(y, 8, window.innerHeight - height - 8);
  el.style.left = Math.round(x) + 'px';
  el.style.top = Math.round(y) + 'px';
  el.style.transformOrigin = opts.origin
    ? 'top left'
    : (opts.side === 'top' ? 'bottom ' : 'top ') + (align === 'start' ? 'left' : align === 'end' ? 'right' : 'center');

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    if (active?.el === el) active = null;
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('pointerdown', onPointerDown, true);
    window.removeEventListener('resize', close);
    opts.anchor?.setAttribute('aria-expanded', 'false');
    void exit(el, 'menu', 130).then(() => {
      el.remove();
      opts.onClose?.();
    });
  };

  const onPointerDown = (event: PointerEvent) => {
    const node = event.target as Node;
    if (el.contains(node) || opts.anchor?.contains(node)) return;
    close();
  };

  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const items = Array.from(el.querySelectorAll<HTMLElement>('.menu-item:not([disabled])'));
    if (!items.length) return;
    event.preventDefault();
    const index = items.indexOf(document.activeElement as HTMLElement);
    const next = event.key === 'ArrowDown'
      ? (index + 1) % items.length
      : (index - 1 + items.length) % items.length;
    items[next].focus();
  };

  window.addEventListener('keydown', onKey, true);
  window.addEventListener('pointerdown', onPointerDown, true);
  window.addEventListener('resize', close);
  opts.anchor?.setAttribute('aria-expanded', 'true');
  void enter(el, 'menu', 200);

  active = { el, close, anchor: opts.anchor ?? null, onClose: opts.onClose };
  return active;
}

/** Popover anchored to an element. */
export function openPopover(opts: {
  anchor: HTMLElement;
  content: HTMLElement;
  align?: 'start' | 'center' | 'end';
  side?: 'bottom' | 'top';
  className?: string;
  onClose?: () => void;
}): Floating {
  // Clicking the anchor again while its popover is open just closes it.
  if (active && active.anchor === opts.anchor) {
    const open = active;
    open.close();
    return open;
  }
  return float(opts.content, opts.anchor.getBoundingClientRect(), {
    align: opts.align,
    side: opts.side,
    className: opts.className,
    anchor: opts.anchor,
    onClose: opts.onClose,
  });
}

/** Menu anchored to a point (context menu). */
export function openMenuAt(x: number, y: number, content: HTMLElement): Floating {
  return float(content, { left: x, top: y, right: x, bottom: y, width: 0, height: 0 }, {
    className: 'ctxmenu',
    origin: { x, y },
  });
}

/** Build a list of menu items. */
export function buildMenu(entries: MenuEntry[]): HTMLElement {
  const menu = h('div', { class: 'menu', role: 'menu' });
  for (const entry of entries) {
    if (entry.separator) {
      menu.append(h('div', { class: 'menu-sep', role: 'separator' }));
      continue;
    }
    const item = h(
      'button',
      {
        type: 'button',
        class: 'menu-item' + (entry.danger ? ' is-danger' : ''),
        role: 'menuitem',
        disabled: entry.disabled,
      },
      entry.icon ? icon(entry.icon) : h('span', { class: 'menu-ico-gap' }),
      h('span', { class: 'menu-label', textContent: entry.label ?? '' }),
      entry.keys
        ? h(
            'span',
            { class: 'menu-keys' },
            entry.keys.split('+').map((key) => h('kbd', { textContent: key })),
          )
        : null,
    );
    item.addEventListener('click', () => {
      if (entry.disabled) return;
      active?.close();
      entry.onSelect?.();
    });
    menu.append(item);
  }
  return menu;
}
