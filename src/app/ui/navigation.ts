import { COMMANDS, commandEnabled, getCommand, runCommand, type ActionId, type CommandContext, type ShortcutManager } from '../commands';
import { baseName } from '../platform';
import { clearRecent, recentFiles, type Documents } from '../document';
import { h, icon } from '../dom';
import { getHeadings } from '../../editor/editor';
import { openModal } from './dialogs';
import { buildMenu, openPopover, type MenuEntry } from './popover';

export function fileMenu(anchor: HTMLElement, ctx: CommandContext, keys: ShortcutManager) {
  const entry = (id: ActionId): MenuEntry => ({
    label: getCommand(id).label, icon: getCommand(id).icon,
    keys: keys.keyboardFor(id) ?? undefined, onSelect: () => runCommand(ctx, id),
  });
  const recent = recentFiles();
  const menu = buildMenu([
    entry('new'), entry('open'), entry('save'), entry('saveAs'), entry('close'),
    { separator: true }, entry('recover'), entry('copyMarkdown'), entry('exportHtml'), entry('exportPdf'),
  ]);
  if (recent.length) {
    const list = buildMenu(recent.map(path => ({
      label: baseName(path), icon: 'fileText', onSelect: () => void ctx.documents.open([path]),
    })));
    list.querySelectorAll('.menu-label').forEach((label, i) => {
      label.append(h('small', { textContent: recent[i] }));
      label.parentElement!.dataset.tip = recent[i];
    });
    menu.append(h('div', { class: 'menu-sep' }), h('div', { class: 'pop-title', textContent: '最近打开' }), list,
      buildMenu([{ label: '清除最近打开记录', icon: 'trash', onSelect: clearRecent }]));
  }
  openPopover({ anchor, align: 'start', className: 'file-menu', content: menu });
}

export function createTabs(docs: Documents) {
  const row = h('div', { class: 'tab-strip', role: 'tablist', 'aria-label': '打开的文档' });
  const add = h('button', { class: 'icon-btn', type: 'button', 'data-tip': '新建', 'aria-label': '新建标签页',
    onclick: () => docs.create() }, icon('plus'));
  const el = h('div', { class: 'document-tabs' }, row, add);
  row.addEventListener('wheel', event => {
    if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) row.scrollLeft += event.deltaY;
  });
  let previous = '';
  const sync = () => {
    const signature = docs.tabs.map(t => t.id + t.name + t.dirty + (t === docs.active)).join('|');
    if (previous === signature) return;
    previous = signature;
    el.hidden = docs.tabs.length < 2;
    row.replaceChildren(...docs.tabs.map((tab, i) => {
      const close = () => void docs.close(tab);
      const item = h('div', { class: 'document-tab', 'data-active': String(tab === docs.active) },
        h('button', {
          class: 'tab-name', type: 'button', role: 'tab', 'aria-selected': String(tab === docs.active),
          'data-tip': tab.path ?? tab.name, onclick: () => docs.select(i),
        }, icon('fileText'), h('span', { textContent: tab.name }),
        tab.dirty ? h('i', { 'aria-label': '未保存' }) : null),
        h('button', { type: 'button', class: 'tab-close', 'aria-label': '关闭 ' + tab.name, onclick: close }, icon('close')),
      );
      item.addEventListener('mousedown', event => { if (event.button === 1) event.preventDefault(); });
      item.addEventListener('auxclick', event => { if (event.button === 1) close(); });
      return item;
    }));
    row.querySelector('[aria-selected=true]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  };
  return { el, sync };
}

export async function commandPalette(ctx: CommandContext, keys: ShortcutManager, goHeading: (index: number) => void) {
  const query = h('input', {
    class: 'field-input', 'aria-label': '搜索命令或标题', placeholder: '搜索命令、快捷键，或输入 @ 跳转到标题…',
    type: 'text', autocomplete: 'off', 'data-autofocus': '',
  });
  const results = h('div', { class: 'command-list', role: 'listbox', id: 'command-list' });
  const commands = COMMANDS.filter(c => c.id !== 'commands' && commandEnabled(ctx, c)).map(c => ({
    name: c.label, hint: keys.keyboardFor(c.id) ?? '', icon: c.icon ?? 'type' as const, term: c.id,
    run: () => runCommand(ctx, c.id),
  }));
  const headings = getHeadings(ctx.editor).map((heading, index) => ({
    name: heading.text, hint: 'H' + heading.level, icon: 'list' as const, term: '', run: () => goHeading(index),
  }));
  let items: (typeof commands[number] | typeof headings[number])[] = commands;
  let index = 0;
  const select = (i: number) => {
    if (!items.length) return;
    results.children[index]?.setAttribute('aria-selected', 'false');
    index = (i + items.length) % items.length;
    const item = results.children[index];
    item.setAttribute('aria-selected', 'true');
    item.scrollIntoView({ block: 'nearest' });
    query.setAttribute('aria-activedescendant', item.id);
  };
  let choose = () => {};
  const populate = () => {
    const term = query.value.trim().toLowerCase();
    const value = term.replace(/^@\s*/, '');
    const pool = term.startsWith('@') ? headings : term ? [...commands, ...headings] : commands;
    items = pool.filter(item => (item.name + item.hint + item.term).toLowerCase().includes(value));
    results.replaceChildren(...items.map((item, i) => h('button', {
      class: 'command-item', role: 'option', id: 'command-' + i, type: 'button', tabIndex: -1,
      onclick: () => { index = i; choose(); },
    }, icon(item.icon), h('span', { textContent: item.name }),
    item.hint ? h('kbd', { textContent: item.hint }) : null)));
    if (!items.length) results.append(h('p', { class: 'outline-empty', textContent: '没有匹配的命令或标题' }));
    select(0);
  };
  const result = await openModal({
    title: '命令面板', icon: 'command', width: '540px', className: 'command-modal', body: [query, results], actions: [],
    onMount: api => {
      choose = () => { if (items[index]) api.close('go'); };
      query.addEventListener('input', populate);
      query.addEventListener('keydown', event => {
        if (event.isComposing) return;
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          select(index + (event.key === 'ArrowDown' ? 1 : -1));
        }
        if (event.key === 'Enter') choose();
      });
      populate();
    },
  });
  if (result === 'go') items[index]?.run();
}
