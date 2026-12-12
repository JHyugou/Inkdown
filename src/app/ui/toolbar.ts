import { h, icon, debounce } from '../dom';
import { bounce } from '../motion';
import {
  getCommand,
  commandEnabled,
  runCommand,
  type ActionId,
  type CommandContext,
  type ShortcutManager,
} from '../commands';
import { buildMenu, openPopover } from './popover';

/* ------------------------------------------------------------------ */
/* Toolbar                                                             */
/* ------------------------------------------------------------------ */

interface ToolButton {
  el: HTMLButtonElement;
  wasActive: boolean;
}

interface ToolGroup {
  el: HTMLElement;
  ids: ActionId[];
  single: boolean;
  indicator: HTMLElement | null;
  activeId: ActionId | null | undefined;
  placed: boolean;
}

const LEFT: Array<{ name: string; ids: ActionId[]; single?: boolean }> = [
  { name: 'file', ids: ['new', 'open', 'save'] },
  { name: 'heading', ids: ['heading1', 'heading2', 'heading3'], single: true },
  { name: 'mark', ids: ['bold', 'italic', 'strike', 'code', 'link'] },
  { name: 'block', ids: ['bulletList', 'orderedList', 'taskList', 'blockquote', 'codeBlock'] },
  { name: 'insert', ids: ['table', 'image', 'horizontalRule', 'math', 'mermaid'] },
  { name: 'history', ids: ['undo', 'redo'] },
];

const RIGHT: ActionId[] = ['outline', 'focusMode'];

export interface Toolbar {
  el: HTMLElement;
  update(): void;
  syncKeys(): void;
}

export function createToolbar(ctx: CommandContext, shortcuts: ShortcutManager): Toolbar {
  const buttons = new Map<ActionId, ToolButton>();
  const groups: ToolGroup[] = [];

  const makeButton = (id: ActionId): HTMLButtonElement => {
    const command = getCommand(id);
    const glyph = command.glyph
      ? h(command.glyphTag ?? 'span', { class: 'tool-glyph', textContent: command.glyph })
      : command.icon
        ? icon(command.icon, 'ico tool-ico')
        : null;
    const el = h(
      'button',
      {
        type: 'button',
        class: 'tool',
        'data-cmd': id,
        'data-tip': command.label,
        'aria-label': command.label,
      },
      h('span', { class: 'tool-bg', 'aria-hidden': 'true' }),
      glyph,
      command.showLabel ? h('span', { class: 'tool-label', textContent: command.label }) : null,
    );
    el.addEventListener('click', (event) => {
      runCommand(ctx, id, { x: event.clientX, y: event.clientY });
    });
    buttons.set(id, { el, wasActive: false });
    return el;
  };

  const makeGroup = (name: string, ids: ActionId[], single = false): HTMLElement => {
    const indicator = single ? h('span', { class: 'group-indicator', 'aria-hidden': 'true' }) : null;
    const el = h(
      'div',
      {
        class: 'tool-group' + (single ? ' is-single' : ''),
        'data-group': name,
        role: 'group',
        'aria-label': name,
      },
      indicator,
      ids.map(makeButton),
    );
    groups.push({ el, ids, single, indicator, activeId: undefined, placed: false });
    return el;
  };

  const exportButton = h(
    'button',
    {
      type: 'button',
      class: 'tool tool-menu',
      'data-tip': '导出',
      'aria-label': '导出',
      'aria-haspopup': 'menu',
      'aria-expanded': 'false',
    },
    h('span', { class: 'tool-bg', 'aria-hidden': 'true' }),
    icon('export', 'ico tool-ico'),
    h('span', { class: 'tool-caret' }, icon('chevronDown', 'ico')),
  );
  exportButton.addEventListener('click', () => {
    openPopover({
      anchor: exportButton,
      align: 'end',
      className: 'menu-pop',
      content: buildMenu([
        {
          label: '导出 HTML',
          icon: 'fileCode',
          keys: shortcuts.keyboardFor('exportHtml') ?? undefined,
          onSelect: () => ctx.exportHtml(),
        },
        {
          label: '导出 PDF',
          icon: 'printer',
          keys: shortcuts.keyboardFor('exportPdf') ?? undefined,
          onSelect: () => ctx.exportPdf(),
        },
      ]),
    });
  });

  const compactActions = ['heading3', 'strike', 'horizontalRule', 'math', 'mermaid'] as const;
  const more = h('button', {
    type: 'button', class: 'tool', 'data-tip': '更多格式', 'aria-label': '更多格式', 'aria-haspopup': 'menu',
  }, icon('more'));
  more.addEventListener('click', () => openPopover({
    anchor: more, align: 'end',
    content: buildMenu(compactActions.map(id => ({
      label: getCommand(id).label, icon: getCommand(id).icon,
      keys: shortcuts.keyboardFor(id) ?? undefined, onSelect: () => runCommand(ctx, id),
    }))),
  }));

  const el = h(
    'div',
    { class: 'toolbar', id: 'toolbar', role: 'toolbar', 'aria-label': '格式工具栏' },
    LEFT.map((group, index) => [
      index > 0 ? h('span', { class: 'tool-sep', 'aria-hidden': 'true' }) : null,
      makeGroup(group.name, group.ids, group.single),
    ]),
    h('div', { class: 'tool-group compact-actions' }, more),
    h('span', { class: 'tool-spacer' }),
    makeGroup('view', RIGHT),
    h('span', { class: 'tool-sep', 'aria-hidden': 'true' }),
    h('div', { class: 'tool-group', 'data-group': 'export', role: 'group', 'aria-label': '导出' }, exportButton),
  );

  // Horizontal overflow: translate vertical wheel into horizontal scrolling.
  el.addEventListener(
    'wheel',
    (event) => {
      if (el.scrollWidth <= el.clientWidth) return;
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      el.scrollLeft += event.deltaY;
      event.preventDefault();
    },
    { passive: false },
  );

  const syncKeys = () => {
    for (const [id, entry] of buttons) {
      const keys = shortcuts.keyboardFor(id);
      if (keys) entry.el.dataset.keys = keys;
      else delete entry.el.dataset.keys;
    }
  };

  const update = () => {
    for (const group of groups) {
      for (const id of group.ids) {
        const entry = buttons.get(id);
        if (!entry) continue;
        const command = getCommand(id);
        const active = ctx.documents.inSource && command.group !== 'view' ? false : command.active?.(ctx) ?? false;
        const disabled = !commandEnabled(ctx, command);
        if (active !== entry.wasActive) {
          entry.el.classList.toggle('is-active', active);
          if (command.active) entry.el.setAttribute('aria-pressed', String(active));
          if (active && entry.wasActive === true && !group.single) {
            bounce(entry.el.querySelector('.tool-ico, .tool-glyph') ?? entry.el);
          }
          entry.wasActive = active;
        }
        if (entry.el.disabled !== disabled) entry.el.disabled = disabled;
      }

      if (group.single && group.indicator) {
        const activeId = group.ids.find((id) => buttons.get(id)?.wasActive) ?? null;
        if (activeId === group.activeId) continue;
        group.activeId = activeId;
        group.el.classList.toggle('has-active', activeId !== null);
        if (activeId) {
          const button = buttons.get(activeId)?.el;
          if (button) {
            const instant = !group.placed;
            group.indicator.style.setProperty('--ix', button.offsetLeft + 'px');
            group.indicator.style.setProperty('--iy', button.offsetTop + 'px');
            group.indicator.style.setProperty('--iw', button.offsetWidth + 'px');
            group.indicator.style.setProperty('--ih', button.offsetHeight + 'px');
            if (instant) {
              group.indicator.classList.add('no-anim');
              requestAnimationFrame(() =>
                requestAnimationFrame(() => group.indicator?.classList.remove('no-anim')),
              );
            }
            group.placed = true;
          }
        }
      }
    }
  };

  const remeasure = debounce(() => {
    for (const group of groups) group.activeId = undefined;
    update();
  }, 120);
  window.addEventListener('resize', remeasure);
  new ResizeObserver(remeasure).observe(el);

  syncKeys();
  update();
  return { el, update, syncKeys };
}
