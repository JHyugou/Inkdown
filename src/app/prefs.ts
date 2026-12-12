export type Align = 'auto' | 'left' | 'center';
export type Width = 'auto' | 'narrow' | 'medium' | 'wide' | 'full';

export interface Prefs {
  drafts: boolean;
  autoSave: boolean;
  syncScroll: boolean;
  /** Show the document outline panel. */
  outline: boolean;
  /** Until the user chooses, the outline follows the window width. */
  outlineAuto: boolean;
  /** Editor zoom factor (0.8 – 1.5). */
  zoom: number;
  /** Interface animations on / off. */
  motion: boolean;
  /** Text column alignment; 'auto' follows the theme. */
  align: Align;
  /** Text column width; 'auto' follows the theme. */
  width: Width;
}

const KEY = 'mdreader.prefs.v2';
const ALIGNS: readonly Align[] = ['auto', 'left', 'center'];
const WIDTHS: readonly Width[] = ['auto', 'narrow', 'medium', 'wide', 'full'];

export function loadPrefs(): Prefs {
  const prefs: Prefs = {
    drafts: true,
    autoSave: false,
    syncScroll: true,
    outline: true,
    outlineAuto: true,
    zoom: 1,
    motion: true,
    align: 'auto',
    width: 'auto',
  };
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>;
    for (const key of ['drafts', 'autoSave', 'syncScroll'] as const) {
      if (typeof parsed[key] === 'boolean') prefs[key] = parsed[key]!;
    }
    if (typeof parsed.outline === 'boolean') prefs.outline = parsed.outline;
    if (typeof parsed.outlineAuto === 'boolean') prefs.outlineAuto = parsed.outlineAuto;
    if (typeof parsed.motion === 'boolean') prefs.motion = parsed.motion;
    if (typeof parsed.zoom === 'number' && parsed.zoom >= 0.8 && parsed.zoom <= 1.5) {
      prefs.zoom = parsed.zoom;
    }
    if (ALIGNS.includes(parsed.align as Align)) prefs.align = parsed.align as Align;
    if (WIDTHS.includes(parsed.width as Width)) prefs.width = parsed.width as Width;
  } catch {
    /* corrupted or unavailable storage — defaults */
  }
  return prefs;
}

export function savePrefs(prefs: Prefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    /* ignore */
  }
}

/** Push preferences into the document (CSS variables / data attributes). */
export function applyPrefs(prefs: Prefs): void {
  const root = document.documentElement;
  root.style.setProperty('--zoom', String(prefs.zoom));
  root.dataset.motion = prefs.motion ? 'full' : 'reduced';
  root.dataset.align = prefs.align;
  root.dataset.width = prefs.width;
}
