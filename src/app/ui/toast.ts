import { h, icon } from '../dom';
import type { IconName } from '../icons';
import { enter, exit, reducedMotion } from '../motion';

export type ToastKind = 'info' | 'success' | 'error';

const ICONS: Record<ToastKind, IconName> = {
  info: 'info',
  success: 'checkCircle',
  error: 'alert',
};

function host(): HTMLElement {
  let el = document.getElementById('toasts');
  if (!el) {
    el = h('div', { id: 'toasts', class: 'toasts', 'aria-live': 'polite' });
    document.body.append(el);
  }
  return el;
}

/** Non-blocking notification in the bottom-right corner. */
export function toast(
  message: string,
  opts: { kind?: ToastKind; duration?: number; icon?: IconName } = {},
): void {
  const kind = opts.kind ?? 'info';
  const duration = opts.duration ?? 3200;
  const bar = h('span', { class: 'toast-bar' });
  const el = h(
    'div',
    { class: 'toast is-' + kind, role: 'status' },
    icon(opts.icon ?? ICONS[kind], 'ico toast-ico'),
    h('span', { class: 'toast-text', textContent: message }),
    bar,
  );

  const container = host();
  while (container.children.length >= 4) container.firstElementChild?.remove();
  container.append(el);
  void enter(el, 'toast', 320);

  if (!reducedMotion()) {
    bar.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], {
      duration,
      easing: 'linear',
      fill: 'forwards',
    });
  }

  let timer = window.setTimeout(dismiss, duration);
  const pause = () => {
    window.clearTimeout(timer);
    bar.getAnimations().forEach((a) => a.pause());
  };
  const resume = () => {
    bar.getAnimations().forEach((a) => a.play());
    timer = window.setTimeout(dismiss, 1400);
  };
  async function dismiss(): Promise<void> {
    window.clearTimeout(timer);
    el.removeEventListener('pointerenter', pause);
    el.removeEventListener('pointerleave', resume);
    await exit(el, 'toast', 180);
    el.remove();
  }
  el.addEventListener('pointerenter', pause);
  el.addEventListener('pointerleave', resume);
  el.addEventListener('click', () => void dismiss());
}
