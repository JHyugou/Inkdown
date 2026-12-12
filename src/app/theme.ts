import { reducedMotion } from './motion';

export type Family = 'flat' | 'news' | 'swiss';
export type Scheme = 'light' | 'dark';

export interface Theme {
  family: Family;
  scheme: Scheme;
}

export const FAMILIES: ReadonlyArray<{ id: Family; name: string; en: string; desc: string }> = [
  { id: 'flat', name: '扁平', en: 'Flat', desc: '色块 · 圆润 · 弹性' },
  { id: 'news', name: '新闻', en: 'News', desc: '衬线 · 报头 · 双线' },
  { id: 'swiss', name: '瑞士', en: 'Swiss', desc: '网格 · 粗线 · 留白' },
];

export const SCHEMES: ReadonlyArray<{ id: Scheme; name: string }> = [
  { id: 'light', name: '亮色' },
  { id: 'dark', name: '暗色' },
];

const KEY = 'mdreader.theme.v2';
const LEGACY_KEY = 'mdreader.theme';
const listeners = new Set<(theme: Theme) => void>();

function isFamily(value: unknown): value is Family {
  return value === 'flat' || value === 'news' || value === 'swiss';
}

function isScheme(value: unknown): value is Scheme {
  return value === 'light' || value === 'dark';
}

/** Read the persisted theme (migrating the old single-name themes). */
export function storedTheme(): Theme {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Theme>;
      if (isFamily(parsed.family) && isScheme(parsed.scheme)) {
        return { family: parsed.family, scheme: parsed.scheme };
      }
    }
    const legacy = localStorage.getItem(LEGACY_KEY);
    if (legacy === 'sepia') return { family: 'news', scheme: 'light' };
    if (legacy === 'dark' || legacy === 'night') return { family: 'flat', scheme: 'dark' };
  } catch {
    /* storage unavailable — fall through to the default */
  }
  return { family: 'flat', scheme: 'light' };
}

export function currentTheme(): Theme {
  const root = document.documentElement;
  const family = root.dataset.family;
  const scheme = root.dataset.scheme;
  return {
    family: isFamily(family) ? family : 'flat',
    scheme: isScheme(scheme) ? scheme : 'light',
  };
}

export function themeLabel(theme: Theme = currentTheme()): string {
  const family = FAMILIES.find((f) => f.id === theme.family);
  const scheme = SCHEMES.find((s) => s.id === theme.scheme);
  return (family?.name ?? '') + ' · ' + (scheme?.name ?? '');
}

export function onThemeChange(fn: (theme: Theme) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

interface ViewTransitionLike {
  ready: Promise<void>;
  finished: Promise<void>;
}

type StartViewTransition = (callback: () => void) => ViewTransitionLike;

/**
 * Apply a theme. When the browser supports View Transitions the new theme
 * wipes in as a circle expanding from the origin (the click point);
 * otherwise it swaps instantly.
 */
export function applyTheme(next: Theme, origin?: { x: number; y: number }): void {
  const root = document.documentElement;
  const prev = currentTheme();

  const commit = () => {
    root.dataset.family = next.family;
    root.dataset.scheme = next.scheme;
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
    for (const fn of listeners) fn(next);
    document.dispatchEvent(new CustomEvent('mdreader:theme', { detail: next }));
  };

  if (prev.family === next.family && prev.scheme === next.scheme) {
    commit();
    return;
  }

  const start = (document as Document & { startViewTransition?: StartViewTransition })
    .startViewTransition;
  if (!start || reducedMotion()) {
    commit();
    return;
  }

  const x = origin?.x ?? window.innerWidth - 96;
  const y = origin?.y ?? 24;
  root.classList.add('vt-active');
  let transition: ViewTransitionLike;
  try {
    transition = start.call(document, commit);
  } catch {
    root.classList.remove('vt-active');
    commit();
    return;
  }

  transition.ready
    .then(() => {
      const radius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y),
      );
      root.animate(
        {
          clipPath: [
            'circle(0px at ' + x + 'px ' + y + 'px)',
            'circle(' + radius + 'px at ' + x + 'px ' + y + 'px)',
          ],
        },
        {
          duration: 560,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          pseudoElement: '::view-transition-new(root)',
        },
      );
    })
    .catch(() => undefined);

  transition.finished.finally(() => root.classList.remove('vt-active'));
}

export function toggleScheme(origin?: { x: number; y: number }): void {
  const now = currentTheme();
  applyTheme({ family: now.family, scheme: now.scheme === 'light' ? 'dark' : 'light' }, origin);
}

/** Cycle through all six variants: family-major, scheme-minor. */
export function cycleTheme(origin?: { x: number; y: number }): void {
  const now = currentTheme();
  const order: Theme[] = FAMILIES.flatMap((f) => [
    { family: f.id, scheme: 'light' as Scheme },
    { family: f.id, scheme: 'dark' as Scheme },
  ]);
  const index = order.findIndex((t) => t.family === now.family && t.scheme === now.scheme);
  applyTheme(order[(index + 1) % order.length], origin);
}
