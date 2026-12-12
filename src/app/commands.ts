import type { Editor } from '@tiptap/core';
import type { Documents } from './document';
import { flashBlocks } from './motion';
import { isModalOpen, promptDialog } from './ui/dialogs';
import { toast } from './ui/toast';
import type { IconName } from './icons';
import { openMathDialog } from '../editor/math-dialog';
import { MERMAID_TEMPLATE } from '../editor/mermaid';

/* ==================================================================
   Commands — the single source of truth for what the app can do.
   The toolbar, the shortcut system, the settings dialog and the
   context menu are all generated from this list.
   ================================================================== */

export type ActionId =
  | 'new'
  | 'open'
  | 'save'
  | 'saveAs'
  | 'close'
  | 'nextTab'
  | 'prevTab'
  | 'find'
  | 'goToLine'
  | 'recover'
  | 'replace'
  | 'commands'
  | 'rich'
  | 'split'
  | 'source'
  | 'copyMarkdown'
  | 'image'
  | 'heading1'
  | 'heading2'
  | 'heading3'
  | 'heading4'
  | 'heading5'
  | 'heading6'
  | 'bold'
  | 'italic'
  | 'strike'
  | 'code'
  | 'link'
  | 'bulletList'
  | 'orderedList'
  | 'taskList'
  | 'blockquote'
  | 'codeBlock'
  | 'table'
  | 'horizontalRule'
  | 'math'
  | 'mermaid'
  | 'undo'
  | 'redo'
  | 'outline'
  | 'focusMode'
  | 'theme'
  | 'settings'
  | 'exportHtml'
  | 'exportPdf';

export type GroupId = 'file' | 'heading' | 'mark' | 'block' | 'insert' | 'history' | 'view' | 'app';

export interface Origin {
  x: number;
  y: number;
}

export interface CommandContext {
  editor: Editor;
  documents: Documents;
  search(replace: boolean): void;
  palette(): void;
  insertImage(): Promise<void>;
  isOutlineOpen(): boolean;
  toggleOutline(): void;
  isFocusOn(): boolean;
  toggleFocus(): void;
  openSettings(): void;
  cycleTheme(origin?: Origin): void;
  exportHtml(): void;
  exportPdf(): void;
  /** Re-sync toolbar / outline / status bar after a change. */
  refresh(): void;
}

export interface Command {
  id: ActionId;
  label: string;
  group: GroupId;
  icon?: IconName;
  /** Text glyph instead of an icon (H1, B, I, S). */
  glyph?: string;
  glyphTag?: 'b' | 'i' | 's';
  /** Show the label next to the icon in the toolbar. */
  showLabel?: boolean;
  /** Default keyboard shortcut, e.g. 'Ctrl+Shift+X'. */
  keys?: string;
  /** Default mouse side button (3 = back, 4 = forward). */
  mouse?: 3 | 4;
  /** Not rendered in the toolbar. */
  hidden?: boolean;
  /** Flash the affected block(s) after running. */
  block?: boolean;
  run(ctx: CommandContext, origin?: Origin): void | Promise<void>;
  active?(ctx: CommandContext): boolean;
  enabled?(ctx: CommandContext): boolean;
}

/** Top-level blocks touched by the current selection. */
export function selectionBlocks(editor: Editor): HTMLElement[] {
  const root = editor.view.dom;
  const found = new Set<HTMLElement>();
  const { from, to } = editor.state.selection;
  for (const pos of [from, to]) {
    try {
      const { node } = editor.view.domAtPos(pos);
      let el: HTMLElement | null = node instanceof HTMLElement ? node : node.parentElement;
      while (el && el.parentElement !== root) el = el.parentElement;
      if (el && el !== root) found.add(el);
    } catch {
      /* position no longer in the document */
    }
  }
  return [...found];
}

function afterBlockChange(editor: Editor): void {
  const blocks = selectionBlocks(editor);
  if (blocks.length) flashBlocks(editor.view.dom as HTMLElement, blocks);
}

function normalizeUrl(raw: string): string {
  const url = raw.trim();
  if (/^[\w-]+(\.[\w-]+)+([/?#].*)?$/.test(url)) return 'https://' + url;
  return url;
}

function isValidUrl(url: string): boolean {
  return /^(https?:\/\/|mailto:|tel:|#|\/\/|\.{1,2}\/)/i.test(url);
}

const HEADING_LABELS = ['', '一级标题', '二级标题', '三级标题', '四级标题', '五级标题', '六级标题'];

function heading(level: 1 | 2 | 3 | 4 | 5 | 6): Command {
  return {
    id: ('heading' + level) as ActionId,
    label: HEADING_LABELS[level],
    group: 'heading',
    glyph: 'H' + level,
    keys: 'Ctrl+' + level,
    hidden: level > 3,
    block: true,
    run: (c) => {
      c.editor.chain().focus().toggleHeading({ level }).run();
    },
    active: (c) => c.editor.isActive('heading', { level }),
  };
}

export const COMMANDS: Command[] = [
  {
    id: 'new',
    label: '新建',
    group: 'file',
    icon: 'new',
    showLabel: true,
    keys: 'Ctrl+N',
    run: (c) => c.documents.create(),
  },
  {
    id: 'open',
    label: '打开',
    group: 'file',
    icon: 'open',
    showLabel: true,
    keys: 'Ctrl+O',
    run: (c) => c.documents.open(),
  },
  {
    id: 'save',
    label: '保存',
    group: 'file',
    icon: 'save',
    showLabel: true,
    keys: 'Ctrl+S',
    run: async (c) => { await c.documents.save(); },
  },
  { id: 'saveAs', group: 'file', label: '另存为…', keys: 'Ctrl+Shift+S', icon: 'saveAs',
    run: async c => { await c.documents.save(true); } },
  { id: 'close', group: 'file', label: '关闭当前文档', keys: 'Ctrl+W', icon: 'close', run: c => c.documents.close() },
  { id: 'nextTab', group: 'view', label: '下一个标签页', keys: 'Ctrl+Tab', run: c => c.documents.cycle(1) },
  { id: 'prevTab', group: 'view', label: '上一个标签页', keys: 'Ctrl+Shift+Tab', run: c => c.documents.cycle(-1) },
  { id: 'find', group: 'view', label: '查找', keys: 'Ctrl+F', icon: 'search', run: c => c.search(false) },
  { id: 'goToLine', group: 'view', label: '跳转到源码行', keys: 'Ctrl+G', icon: 'fileCode', run: c => c.documents.goToLine() },
  { id: 'recover', group: 'file', label: '找回未保存的草稿', icon: 'clock', run: c => c.documents.recover(true) },
  { id: 'replace', group: 'view', label: '查找和替换', keys: 'Ctrl+H', icon: 'replace', run: c => c.search(true) },
  { id: 'commands', group: 'app', label: '命令面板', keys: 'Ctrl+P', icon: 'command', run: c => c.palette() },
  { id: 'rich', group: 'view', label: '可视化编辑', keys: 'Ctrl+Alt+1', icon: 'edit',
    run: c => c.documents.setMode('rich'), active: c => c.documents.mode === 'rich' },
  { id: 'split', group: 'view', label: '双栏预览', keys: 'Ctrl+Alt+2', icon: 'split',
    run: c => c.documents.setMode('split'), active: c => c.documents.mode === 'split' },
  { id: 'source', group: 'view', label: '源码编辑', keys: 'Ctrl+Alt+3', icon: 'code',
    run: c => c.documents.setMode('source'), active: c => c.documents.mode === 'source' },
  { id: 'copyMarkdown', group: 'file', label: '复制全文 Markdown', icon: 'copy',
    run: async c => {
      await navigator.clipboard.writeText(c.documents.text());
      toast('已复制全文 Markdown', { kind: 'success' });
    } },
  { id: 'image', group: 'insert', label: '插入图片', icon: 'image', keys: 'Ctrl+Shift+I',
    run: c => c.insertImage() },

  heading(1),
  heading(2),
  heading(3),
  heading(4),
  heading(5),
  heading(6),

  {
    id: 'bold',
    label: '加粗',
    group: 'mark',
    glyph: 'B',
    glyphTag: 'b',
    keys: 'Ctrl+B',
    run: (c) => {
      c.editor.chain().focus().toggleBold().run();
    },
    active: (c) => c.editor.isActive('bold'),
  },
  {
    id: 'italic',
    label: '斜体',
    group: 'mark',
    glyph: 'I',
    glyphTag: 'i',
    keys: 'Ctrl+I',
    run: (c) => {
      c.editor.chain().focus().toggleItalic().run();
    },
    active: (c) => c.editor.isActive('italic'),
  },
  {
    id: 'strike',
    label: '删除线',
    group: 'mark',
    glyph: 'S',
    glyphTag: 's',
    keys: 'Ctrl+Shift+X',
    run: (c) => {
      c.editor.chain().focus().toggleStrike().run();
    },
    active: (c) => c.editor.isActive('strike'),
  },
  {
    id: 'code',
    label: '行内代码',
    group: 'mark',
    icon: 'code',
    keys: 'Ctrl+`',
    run: (c) => {
      c.editor.chain().focus().toggleCode().run();
    },
    active: (c) => c.editor.isActive('code'),
  },
  {
    id: 'link',
    label: '插入链接',
    group: 'mark',
    icon: 'link',
    keys: 'Ctrl+K',
    async run(c) {
      const { editor } = c;
      const { from, to } = editor.state.selection;
      const selected = editor.state.doc.textBetween(from, to).trim();
      const existing = editor.getAttributes('link').href as string | undefined;
      const result = await promptDialog({
        title: existing ? '编辑链接' : '插入链接',
        icon: 'link',
        label: '链接地址',
        initial: existing ?? 'https://',
        placeholder: 'https://example.com',
        hint: selected
          ? '将链接应用到选中的「' + (selected.length > 24 ? selected.slice(0, 24) + '…' : selected) + '」'
          : '没有选中文字时，会把地址本身作为链接插入。',
        confirmLabel: existing ? '更新' : '插入',
        extra: existing ? { label: '移除链接', value: 'remove', kind: 'danger' } : undefined,
        validate: (value) => {
          const url = normalizeUrl(value);
          if (!url) return '请输入链接地址';
          if (!isValidUrl(url)) return '地址需以 https://、mailto:、tel:、# 或相对路径开头';
          return null;
        },
      });
      if (!result) return;
      if (result.action === 'remove') {
        editor.chain().focus().extendMarkRange('link').unsetLink().run();
      } else {
        const url = normalizeUrl(result.value);
        if (editor.isActive('link')) {
          editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
        } else if (selected) {
          editor.chain().focus().setLink({ href: url }).run();
        } else {
          editor
            .chain()
            .focus()
            .insertContent({ type: 'text', text: url, marks: [{ type: 'link', attrs: { href: url } }] })
            .run();
        }
      }
      c.refresh();
    },
    active: (c) => c.editor.isActive('link'),
  },

  {
    id: 'bulletList',
    label: '无序列表',
    group: 'block',
    icon: 'list',
    keys: 'Ctrl+Shift+8',
    block: true,
    run: (c) => {
      c.editor.chain().focus().toggleBulletList().run();
    },
    active: (c) => c.editor.isActive('bulletList'),
  },
  {
    id: 'orderedList',
    label: '有序列表',
    group: 'block',
    icon: 'listOrdered',
    keys: 'Ctrl+Shift+7',
    block: true,
    run: (c) => {
      c.editor.chain().focus().toggleOrderedList().run();
    },
    active: (c) => c.editor.isActive('orderedList'),
  },
  {
    id: 'taskList',
    label: '任务列表',
    group: 'block',
    icon: 'task',
    block: true,
    run: (c) => {
      c.editor.chain().focus().toggleTaskList().run();
    },
    active: (c) => c.editor.isActive('taskList'),
  },
  {
    id: 'blockquote',
    label: '引用',
    group: 'block',
    icon: 'quote',
    keys: 'Ctrl+Shift+Q',
    block: true,
    run: (c) => {
      c.editor.chain().focus().toggleBlockquote().run();
    },
    active: (c) => c.editor.isActive('blockquote'),
  },
  {
    id: 'codeBlock',
    label: '代码块',
    group: 'block',
    icon: 'codeBlock',
    keys: 'Ctrl+Shift+C',
    block: true,
    run: (c) => {
      c.editor.chain().focus().toggleCodeBlock().run();
    },
    active: (c) => c.editor.isActive('codeBlock'),
  },

  {
    id: 'table',
    label: '插入表格',
    group: 'insert',
    icon: 'table',
    block: true,
    run: (c) => {
      c.editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
    },
  },
  {
    id: 'horizontalRule',
    label: '分割线',
    group: 'insert',
    icon: 'hr',
    block: true,
    run: (c) => {
      c.editor.chain().focus().setHorizontalRule().run();
    },
  },
  {
    id: 'math',
    label: '插入公式',
    group: 'insert',
    icon: 'math',
    async run(c) {
      const latex = await openMathDialog({ title: '插入公式', initial: '', block: true });
      if (!latex || !latex.trim()) return;
      c.editor.chain().focus().insertBlockMath({ latex: latex.trim() }).run();
      c.refresh();
    },
  },
  {
    id: 'mermaid',
    label: '插入图表',
    group: 'insert',
    icon: 'mermaid',
    block: true,
    run: (c) => {
      c.editor
        .chain()
        .focus()
        .insertContent({ type: 'mermaid', attrs: { source: MERMAID_TEMPLATE } })
        .run();
    },
  },

  {
    id: 'undo',
    keys: 'Ctrl+Z',
    label: '撤销',
    group: 'history',
    icon: 'undo',
    mouse: 3,
    run: (c) => {
      c.editor.chain().focus().undo().run();
    },
    enabled: (c) => c.editor.can().undo(),
  },
  {
    id: 'redo',
    keys: 'Ctrl+Y',
    label: '重做',
    group: 'history',
    icon: 'redo',
    mouse: 4,
    run: (c) => {
      c.editor.chain().focus().redo().run();
    },
    enabled: (c) => c.editor.can().redo(),
  },

  {
    id: 'outline',
    keys: 'Ctrl+Shift+O',
    label: '文档大纲',
    group: 'view',
    icon: 'panel',
    run: (c) => c.toggleOutline(),
    active: (c) => c.isOutlineOpen(),
  },
  {
    id: 'focusMode',
    label: '专注模式',
    group: 'view',
    icon: 'focus',
    keys: 'Ctrl+Shift+F',
    run: (c) => c.toggleFocus(),
    active: (c) => c.isFocusOn(),
  },

  {
    id: 'theme',
    label: '切换主题',
    group: 'app',
    icon: 'palette',
    run: (c, origin) => c.cycleTheme(origin),
  },
  {
    id: 'settings',
    label: '设置',
    group: 'app',
    icon: 'settings',
    keys: 'Ctrl+,',
    run: (c) => c.openSettings(),
  },

  {
    id: 'exportHtml',
    label: '导出 HTML',
    group: 'app',
    icon: 'fileCode',
    hidden: true,
    run: (c) => c.exportHtml(),
  },
  {
    id: 'exportPdf',
    label: '导出 PDF',
    group: 'app',
    icon: 'printer',
    hidden: true,
    run: (c) => c.exportPdf(),
  },
];

const BY_ID = new Map(COMMANDS.map((command) => [command.id, command]));

export function getCommand(id: ActionId): Command {
  const command = BY_ID.get(id);
  if (!command) throw new Error('Unknown command: ' + id);
  return command;
}

function sourceAction(ctx: CommandContext, command: Command) {
  return ctx.documents.inSource && command.id !== 'image' &&
    ['heading', 'mark', 'block', 'insert', 'history'].includes(command.group);
}

export function commandEnabled(ctx: CommandContext, command: Command) {
  return sourceAction(ctx, command) ? ctx.documents.source.canRun(command.id) : command.enabled?.(ctx) ?? true;
}

export function runCommand(ctx: CommandContext, id: ActionId, origin?: Origin): void {
  const command = getCommand(id);
  if (!commandEnabled(ctx, command)) return;
  void (async () => {
    if (sourceAction(ctx, command)) await ctx.documents.source.run(id);
    else {
      await command.run(ctx, origin);
      if (command.block) afterBlockChange(ctx.editor);
    }
    ctx.refresh();
  })().catch(error => reportError(command.label + '失败', error));
}

/* ==================================================================
   Customisable shortcuts (keyboard + mouse side buttons)
   ================================================================== */

export interface Binding {
  keyboard: string | null;
  mouse: number | null;
}

export type Bindings = Record<ActionId, Binding>;

export interface ShortcutManager {
  getBindings(): Bindings;
  setBindings(bindings: Bindings): void;
  resetToDefaults(): void;
  setPaused(paused: boolean): void;
  keyboardFor(action: ActionId): string | null;
  mouseFor(action: ActionId): number | null;
  attach(): void;
  detach(): void;
}

const STORAGE_KEY = 'mdreader.shortcuts.v2';
const MODIFIER_KEYS = new Set(['Control', 'Shift', 'Alt', 'Meta']);

export function mouseLabel(button: number | null): string {
  if (button === 3) return '侧键①（后退）';
  if (button === 4) return '侧键②（前进）';
  return '未设置';
}

function keyLabel(event: KeyboardEvent): string | null {
  if (MODIFIER_KEYS.has(event.key)) return null;
  if (/^Key[A-Z]$/.test(event.code)) return event.code.slice(3);
  if (/^Digit[0-9]$/.test(event.code)) return event.code.slice(5);
  if (/^Numpad[0-9]$/.test(event.code)) return event.code.slice(6);
  return event.key;
}

/** Layout-independent combo string, e.g. 'Ctrl+Shift+X'. */
export function comboFromKeyboardEvent(event: KeyboardEvent): string | null {
  const label = keyLabel(event);
  if (!label) return null;
  let combo = '';
  if (event.ctrlKey || event.metaKey) combo += 'Ctrl+';
  if (event.shiftKey) combo += 'Shift+';
  if (event.altKey) combo += 'Alt+';
  return combo + label;
}

function defaultBindings(): Bindings {
  const out = {} as Bindings;
  for (const command of COMMANDS) {
    out[command.id] = { keyboard: command.keys ?? null, mouse: command.mouse ?? null };
  }
  return out;
}

function loadBindings(): Bindings {
  const result = defaultBindings();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return result;
    const parsed = JSON.parse(raw) as Partial<Record<ActionId, Partial<Binding>>>;
    for (const command of COMMANDS) {
      const saved = parsed[command.id];
      if (!saved || typeof saved !== 'object') {
        if (command.keys && Object.values(parsed).some(other => other?.keyboard === command.keys)) {
          result[command.id].keyboard = null;
        }
        continue;
      }
      result[command.id] = {
        keyboard: typeof saved.keyboard === 'string' ? saved.keyboard : null,
        mouse: saved.mouse === 3 || saved.mouse === 4 ? saved.mouse : null,
      };
    }
  } catch {
    /* corrupted storage — defaults */
  }
  return result;
}

function saveBindings(bindings: Bindings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(bindings));
  } catch {
    /* storage unavailable — in-memory only */
  }
}

export function createShortcutManager(
  onAction: (action: ActionId, origin?: Origin) => void,
): ShortcutManager {
  let bindings = loadBindings();
  let paused = false;

  const findByKeyboard = (combo: string): ActionId | null =>
    COMMANDS.find((command) => bindings[command.id].keyboard === combo)?.id ?? null;

  const findByMouse = (button: number): ActionId | null =>
    COMMANDS.find((command) => bindings[command.id].mouse === button)?.id ?? null;

  function onKeyDown(event: KeyboardEvent): void {
    if (paused || isModalOpen() || event.isComposing) return;
    const target = event.target;
    const combo = comboFromKeyboardEvent(event);
    if (!combo) return;
    const action = findByKeyboard(combo);
    if (!action) return;
    if ((target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) &&
      !['save', 'saveAs', 'find', 'replace'].includes(action)) return;
    // Claim the key: TipTap's own keymap must not toggle the same mark again.
    event.preventDefault();
    event.stopPropagation();
    onAction(action);
  }

  function onMouseDown(event: MouseEvent): void {
    if (paused || isModalOpen() || (event.button !== 3 && event.button !== 4)) return;
    const action = findByMouse(event.button);
    if (!action) return;
    event.preventDefault();
    onAction(action);
  }

  return {
    getBindings: () => bindings,
    setBindings(next) {
      bindings = next;
      saveBindings(next);
    },
    resetToDefaults() {
      bindings = defaultBindings();
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        /* ignore */
      }
    },
    setPaused(value) {
      paused = value;
    },
    keyboardFor: (action) => bindings[action].keyboard,
    mouseFor: (action) => bindings[action].mouse,
    attach() {
      window.addEventListener('keydown', onKeyDown, true);
      window.addEventListener('mousedown', onMouseDown, true);
    },
    detach() {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('mousedown', onMouseDown, true);
    },
  };
}

/** Report a failure to the user without any native dialog. */
export function reportError(title: string, error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  toast(title + '：' + message, { kind: 'error', duration: 5200 });
}
