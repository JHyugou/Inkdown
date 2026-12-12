import { h, icon } from '../dom';
import { tweenNumber } from '../motion';

/* ------------------------------------------------------------------ */
/* Status bar                                                          */
/* ------------------------------------------------------------------ */

export interface Statusbar {
  el: HTMLElement;
  themeButton: HTMLButtonElement;
  setFile(path: string | null): void;
  setSelection(count: number): void;
  setCounts(words: number, chars: number, minutes: number): void;
  setCursor(line: number, column: number): void;
  setZoom(zoom: number): void;
  setTheme(label: string): void;
}

const fmt = (value: number) => Math.round(value).toLocaleString('en-US');

export function createStatusbar(handlers: {
  onZoom(delta: number): void;
  onZoomReset(): void;
  onCursor(): void;
  onTheme(): void;
}): Statusbar {
  const fileText = h('span', { class: 'st-file-text', textContent: '未命名' });
  const file = h('span', { class: 'st-item st-file' }, icon('fileText'), fileText);

  const words = h('b', { textContent: '0' });
  const chars = h('b', { textContent: '0' });
  const minutes = h('b', { textContent: '1' });
  const selected = h('span', { class: 'st-item st-selected', hidden: true });
  const cursor = h('span', { class: 'st-cursor-text', textContent: '行 1，列 1' });
  const zoomValue = h('span', { class: 'st-zoom-val', textContent: '100%' });

  const zoomOut = h('button', { type: 'button', class: 'st-btn', 'aria-label': '缩小', 'data-tip': '缩小' }, icon('minus'));
  const zoomReset = h('button', { type: 'button', class: 'st-btn st-zoom-val-btn', 'aria-label': '重置缩放', 'data-tip': '重置缩放' }, zoomValue);
  const zoomIn = h('button', { type: 'button', class: 'st-btn', 'aria-label': '放大', 'data-tip': '放大' }, icon('plus'));
  zoomOut.addEventListener('click', () => handlers.onZoom(-0.1));
  zoomIn.addEventListener('click', () => handlers.onZoom(0.1));
  zoomReset.addEventListener('click', () => handlers.onZoomReset());

  const themeText = h('span', { class: 'st-theme-text', textContent: '' });
  const themeButton = h('button', { type: 'button', class: 'st-btn st-theme', 'data-tip': '切换主题', 'aria-label': '切换主题' }, icon('palette'), themeText);
  themeButton.addEventListener('click', () => handlers.onTheme());

  const sep = () => h('span', { class: 'st-sep', 'aria-hidden': 'true' });

  const el = h(
    'footer',
    { class: 'statusbar', id: 'statusbar' },
    h('div', { class: 'st-left' }, file),
    h('div', { class: 'st-spacer' }),
    h(
      'div',
      { class: 'st-right' },
      selected,
      h('span', { class: 'st-item', 'data-tip': '字数' }, words, h('span', { textContent: '字' })),
      h('span', { class: 'st-item', 'data-tip': '字符数（不含空白）' }, chars, h('span', { textContent: '字符' })),
      h('span', { class: 'st-item st-hide-sm', 'data-tip': '预计阅读时间' }, icon('clock'), minutes, h('span', { textContent: '分钟' })),
      sep(),
      h('button', { type: 'button', class: 'st-item st-btn st-cursor', 'data-tip': '跳转到源码行', onclick: handlers.onCursor }, cursor),
      sep(),
      h('div', { class: 'st-zoom', role: 'group', 'aria-label': '缩放' }, zoomOut, zoomReset, zoomIn),
      sep(),
      themeButton,
    ),
  );

  return {
    el,
    themeButton,
    setSelection(count) {
      selected.hidden = !count;
      selected.textContent = '已选 ' + fmt(count) + ' 字符';
    },
    setFile(path) {
      fileText.textContent = path ?? '未命名';
      file.dataset.tip = path ?? '尚未保存到文件';
    },
    setCounts(wordCount, charCount, mins) {
      tweenNumber(words, wordCount, fmt);
      tweenNumber(chars, charCount, fmt);
      tweenNumber(minutes, mins, fmt);
    },
    setCursor(line, column) {
      cursor.textContent = '行 ' + line + '，列 ' + column;
    },
    setZoom(zoom) {
      zoomValue.textContent = Math.round(zoom * 100) + '%';
    },
    setTheme(label) {
      themeText.textContent = label;
    },
  };
}
