/**
 * Motion helpers. Everything animated in the app goes through here so that
 * "reduce motion" is honoured in one place.
 */

export function reducedMotion(): boolean {
  return (
    document.documentElement.dataset.motion === 'reduced' ||
    (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
  );
}

const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
const EASE_IN = 'cubic-bezier(0.4, 0, 1, 1)';
const EASE_SPRING = 'cubic-bezier(0.34, 1.56, 0.64, 1)';

export type Preset = 'pop' | 'fade' | 'rise' | 'toast' | 'menu';

const PRESETS: Record<Preset, { in: Keyframe[]; out: Keyframe[] }> = {
  pop: {
    in: [
      { opacity: 0, transform: 'translateY(10px) scale(0.96)' },
      { opacity: 1, transform: 'translateY(0) scale(1)' },
    ],
    out: [
      { opacity: 1, transform: 'translateY(0) scale(1)' },
      { opacity: 0, transform: 'translateY(6px) scale(0.97)' },
    ],
  },
  fade: {
    in: [{ opacity: 0 }, { opacity: 1 }],
    out: [{ opacity: 1 }, { opacity: 0 }],
  },
  rise: {
    in: [
      { opacity: 0, transform: 'translateY(16px)' },
      { opacity: 1, transform: 'translateY(0)' },
    ],
    out: [
      { opacity: 1, transform: 'translateY(0)' },
      { opacity: 0, transform: 'translateY(10px)' },
    ],
  },
  toast: {
    in: [
      { opacity: 0, transform: 'translateX(28px) scale(0.94)' },
      { opacity: 1, transform: 'translateX(0) scale(1)' },
    ],
    out: [
      { opacity: 1, transform: 'translateX(0) scale(1)' },
      { opacity: 0, transform: 'translateX(28px) scale(0.94)' },
    ],
  },
  menu: {
    in: [
      { opacity: 0, transform: 'scale(0.9)' },
      { opacity: 1, transform: 'scale(1)' },
    ],
    out: [
      { opacity: 1, transform: 'scale(1)' },
      { opacity: 0, transform: 'scale(0.95)' },
    ],
  },
};

export function play(
  el: Element,
  keyframes: Keyframe[],
  options: KeyframeAnimationOptions,
): Promise<void> {
  const duration = reducedMotion() ? 0 : Number(options.duration ?? 240);
  const anim = el.animate(keyframes, { ...options, duration });
  return anim.finished.then(
    () => undefined,
    () => undefined,
  );
}

export function enter(el: Element, preset: Preset = 'pop', duration = 260): Promise<void> {
  return play(el, PRESETS[preset].in, { duration, easing: EASE_OUT, fill: 'backwards' });
}

export function exit(el: Element, preset: Preset = 'pop', duration = 150): Promise<void> {
  return play(el, PRESETS[preset].out, { duration, easing: EASE_IN, fill: 'forwards' });
}

let flashStyle: HTMLStyleElement | null = null;
let flashTimer = 0;

/**
 * Wash a tint over top-level editor blocks.
 *
 * Only `data-flash` on the editor root changes; the blocks themselves are
 * left untouched and the overlay is a pseudo-element picked by nth-child.
 * ProseMirror ignores attributes on its own root, but it treats a class
 * change on a block as a document change and re-creates the element before
 * the animation can play.
 */
export function flashBlocks(root: HTMLElement, blocks: Element[]): void {
  const indices = blocks
    .map((block) => Array.prototype.indexOf.call(root.children, block) + 1)
    .filter((index) => index > 0);
  if (!indices.length) return;
  const first = Math.min(...indices);
  const last = Math.max(...indices);

  if (!flashStyle) {
    flashStyle = document.createElement('style');
    flashStyle.id = 'fx-flash-style';
    document.head.append(flashStyle);
  }
  flashStyle.textContent =
    '.tiptap-content[data-flash] > :nth-child(n+' +
    first +
    '):nth-child(-n+' +
    last +
    ')::after { animation: fmt-flash-out 760ms var(--ease) both; }';

  root.removeAttribute('data-flash');
  void root.offsetWidth;
  root.setAttribute('data-flash', '');
  window.clearTimeout(flashTimer);
  flashTimer = window.setTimeout(() => root.removeAttribute('data-flash'), 820);
}

/** Small spring bounce — used when a toggle flips on. */
export function bounce(el: Element, amount = 1.26): void {
  if (reducedMotion()) return;
  el.animate(
    [{ transform: 'scale(1)' }, { transform: 'scale(' + amount + ')' }, { transform: 'scale(1)' }],
    { duration: 340, easing: EASE_SPRING },
  );
}

const tweens = new WeakMap<HTMLElement, number>();

/** Count a number up/down inside an element. */
export function tweenNumber(
  el: HTMLElement,
  to: number,
  format: (n: number) => string = (n) => String(Math.round(n)),
  duration = 340,
): void {
  const from = tweens.get(el) ?? to;
  tweens.set(el, to);
  if (from === to || reducedMotion()) {
    el.textContent = format(to);
    return;
  }
  const start = performance.now();
  const step = (now: number) => {
    if (tweens.get(el) !== to) return;
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = format(from + (to - from) * eased);
    if (t < 1) requestAnimationFrame(step);
    else el.textContent = format(to);
  };
  requestAnimationFrame(step);
}
