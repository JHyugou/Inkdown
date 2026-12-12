import type { Editor } from '@tiptap/core';
import { clamp, h, icon } from '../dom';
import type { IconName } from '../icons';

/* ------------------------------------------------------------------ */
/* Floating table toolbar                                              */
/* ------------------------------------------------------------------ */

interface TableAction {
  id: string;
  tip: string;
  icon: IconName;
  danger?: boolean;
  group: number;
}

const ACTIONS: TableAction[] = [
  { id: 'addRowBefore', tip: '在上方插入行', icon: 'rowUp', group: 0 },
  { id: 'addRowAfter', tip: '在下方插入行', icon: 'rowDown', group: 0 },
  { id: 'deleteRow', tip: '删除当前行', icon: 'rowDelete', danger: true, group: 0 },
  { id: 'addColumnBefore', tip: '在左侧插入列', icon: 'colLeft', group: 1 },
  { id: 'addColumnAfter', tip: '在右侧插入列', icon: 'colRight', group: 1 },
  { id: 'deleteColumn', tip: '删除当前列', icon: 'colDelete', danger: true, group: 1 },
  { id: 'toggleHeaderRow', tip: '切换表头行', icon: 'headerRow', group: 2 },
  { id: 'deleteTable', tip: '删除表格', icon: 'trash', danger: true, group: 2 },
];

export interface TableBar {
  el: HTMLElement;
  update(): void;
}

export function createTableBar(editor: Editor, scrollEl: HTMLElement): TableBar {
  const el = h('div', { class: 'tablebar', id: 'tablebar', role: 'toolbar', 'aria-label': '表格工具' });
  let lastGroup = -1;
  for (const action of ACTIONS) {
    if (lastGroup !== -1 && action.group !== lastGroup) {
      el.append(h('span', { class: 'tbar-sep', 'aria-hidden': 'true' }));
    }
    lastGroup = action.group;
    const button = h(
      'button',
      {
        type: 'button',
        class: 'tbar-btn' + (action.danger ? ' is-danger' : ''),
        'data-tip': action.tip,
        'aria-label': action.tip,
      },
      icon(action.icon),
    );
    // Keep the editor selection when clicking a bar button.
    button.addEventListener('mousedown', (event) => event.preventDefault());
    button.addEventListener('click', () => {
      const chain = editor.chain().focus() as unknown as Record<string, () => { run(): boolean }>;
      const run = chain[action.id];
      if (typeof run === 'function') run.call(chain).run();
      update();
    });
    el.append(button);
  }

  let visible = false;

  const hide = () => {
    if (!visible) return;
    visible = false;
    el.classList.remove('is-on');
  };

  const update = () => {
    if (!editor.isEditable || !editor.isActive('table')) {
      hide();
      return;
    }
    const { from } = editor.state.selection;
    let table: HTMLTableElement | null = null;
    try {
      const { node } = editor.view.domAtPos(from);
      const start = node instanceof HTMLElement ? node : node.parentElement;
      table = start?.closest('table') ?? null;
    } catch {
      table = null;
    }
    if (!table) {
      hide();
      return;
    }
    const rect = table.getBoundingClientRect();
    const width = el.offsetWidth;
    const height = el.offsetHeight;
    let x = rect.left + rect.width / 2 - width / 2;
    let y = rect.top - height - 10;
    if (y < 8) y = rect.bottom + 10;
    x = clamp(x, 8, window.innerWidth - width - 8);
    el.style.setProperty('--tbx', Math.round(x) + 'px');
    el.style.setProperty('--tby', Math.round(y) + 'px');
    if (!visible) {
      visible = true;
      el.classList.add('is-on');
    }
  };

  let ticking = false;
  scrollEl.addEventListener(
    'scroll',
    () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        update();
      });
    },
    { passive: true },
  );
  window.addEventListener('resize', update);

  return { el, update };
}
