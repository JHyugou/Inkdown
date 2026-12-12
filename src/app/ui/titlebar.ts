import { h, icon } from '../dom';
import { getCommand, runCommand, type ActionId, type CommandContext, type Origin, type ShortcutManager } from '../commands';
import { fileMenu } from './navigation';

/* ------------------------------------------------------------------ */
/* Title bar: brand, document title, quick actions, window controls    */
/* ------------------------------------------------------------------ */

export interface Titlebar {
  el: HTMLElement;
  actions: HTMLElement;
  windowControls: HTMLElement;
  themeButton: HTMLButtonElement;
  settingsButton: HTMLButtonElement;
  setDocument(name: string, dirty: boolean, path: string | null): void;
  syncKeys(): void;
}

export function createTitlebar(opts: {
  ctx: CommandContext;
  shortcuts: ShortcutManager;
  onTheme(origin: Origin): void;
  onSettings(): void;
}): Titlebar {
  const docName = h('span', { class: 'doc-name', textContent: '未命名' });
  const dirty = h('span', { class: 'doc-dirty', 'aria-hidden': 'true' });
  const docTitle = h(
    'button',
    { type: 'button', class: 'doc-title', 'aria-label': '文件菜单', 'aria-haspopup': 'menu', 'aria-expanded': 'false' },
    docName,
    dirty,
    icon('chevronDown'),
  );
  docTitle.addEventListener('click', () => fileMenu(docTitle, opts.ctx, opts.shortcuts));

  const buttons = new Map<ActionId, HTMLButtonElement>();
  const action = (id: ActionId, text?: string) => {
    const command = getCommand(id);
    const button = h('button', {
      type: 'button', class: text ? 'mode-btn' : 'icon-btn', 'data-cmd': id,
      'data-tip': command.label, 'aria-label': command.label,
      onclick: () => runCommand(opts.ctx, id),
    }, icon(command.icon!), text ? h('span', { textContent: text }) : null);
    buttons.set(id, button);
    return button;
  };
  const modes = h('div', { class: 'modes', role: 'group', 'aria-label': '编辑模式' },
    action('rich', '编辑'), action('split', '双栏'), action('source', '源码'));

  const themeButton = h(
    'button',
    { type: 'button', class: 'icon-btn', 'data-cmd': 'theme', 'data-tip': '主题', 'aria-label': '主题', 'aria-haspopup': 'dialog' },
    icon('palette'),
  );
  themeButton.addEventListener('click', (event) => opts.onTheme({ x: event.clientX, y: event.clientY }));

  const settingsButton = h(
    'button',
    { type: 'button', class: 'icon-btn', 'data-cmd': 'settings', 'data-tip': '设置', 'aria-label': '设置' },
    icon('settings'),
  );
  settingsButton.addEventListener('click', () => opts.onSettings());

  const actions = h('div', { class: 'titlebar-actions' }, modes, action('find'), action('commands'), themeButton, settingsButton);
  const windowControls = h('div', { class: 'win-controls', id: 'win-controls' });

  const el = h(
    'div',
    { class: 'titlebar', id: 'titlebar', 'data-tauri-drag-region': '' },
    h(
      'div',
      { class: 'tb-brand', 'data-tauri-drag-region': '' },
      h('span', { class: 'brand-mark' }, icon('logo')),
      h('span', { class: 'brand-name', textContent: 'Inkdown' }),
    ),
    docTitle,
    h('div', { class: 'titlebar-spacer', 'data-tauri-drag-region': '' }),
    actions,
    windowControls,
  );

  return {
    el,
    actions,
    windowControls,
    themeButton,
    settingsButton,
    setDocument(name, isDirty, path) {
      docName.textContent = name;
      docTitle.dataset.tip = path ? path + ' · 文件菜单' : '文件菜单 · 另存为、最近打开';
      for (const [id, button] of buttons) {
        const command = getCommand(id);
        if (command.active) button.setAttribute('aria-pressed', String(command.active(opts.ctx)));
      }
      dirty.classList.toggle('is-on', isDirty);
      document.title = (isDirty ? '• ' : '') + name + ' — Inkdown';
    },
    syncKeys() {
      buttons.forEach((button, id) => {
        const keys = opts.shortcuts.keyboardFor(id);
        if (keys) button.dataset.keys = keys;
        else delete button.dataset.keys;
      });
      for (const [button, id] of [
        [themeButton, 'theme'],
        [settingsButton, 'settings'],
      ] as const) {
        const keys = opts.shortcuts.keyboardFor(id);
        if (keys) button.dataset.keys = keys;
        else delete button.dataset.keys;
      }
    },
  };
}
