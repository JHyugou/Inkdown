import type { Editor } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import type { EditorState } from '@tiptap/pm/state';
import { markdownState, toMarkdown } from '../editor/editor';
import type { SourceEditor, SourceState, ViewMode } from '../editor/source';
import { reportError } from './commands';
import { availableDrafts, removeDraft, sessionId, writeDraft } from './drafts';
import { debounce, h } from './dom';
import { baseName, isTauri, pickDocuments, pickSavePath, readFileAt, writeTextFile } from './platform';
import type { Prefs } from './prefs';
import { isModalOpen, openModal, promptDialog } from './ui/dialogs';
import { toast } from './ui/toast';

const RECENT = 'mdreader.recent.v1';
const normalize = (text: string) => text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
const fileKey = (path: string) => navigator.platform.startsWith('Win') ? path.replace(/\//g, '\\').toLowerCase() : path;

export function recentFiles(): string[] {
  try {
    const values: unknown = JSON.parse(localStorage.getItem(RECENT) || '[]');
    return Array.isArray(values) ? values.filter(v => typeof v === 'string').slice(0, 10) : [];
  } catch { return []; }
}

export function clearRecent() {
  try { localStorage.removeItem(RECENT); } catch { /* unavailable */ }
}

function remember(path: string) {
  if (!isTauri()) return;
  const files = recentFiles().filter(v => fileKey(v) !== fileKey(path));
  try { localStorage.setItem(RECENT, JSON.stringify([path, ...files].slice(0, 10))); } catch { /* unavailable */ }
}

interface Tab {
  id: string;
  name: string;
  path: string | null;
  mode: ViewMode;
  dirty: boolean;
  rich: EditorState;
  source?: SourceState;
  top: number;
  sourceTop: number;
  // Preserve the actual file, including line endings and a possible BOM.
  disk: string;
  savedNode: Node | null;
  // A parsed snapshot retains the exact Markdown until a rich edit changes it.
  parsed: { text: string; node: Node };
  // The latest source edit may be semantically equivalent to the saved file
  // (e.g. extra blank lines). A rich undo must restore its exact spelling.
  sourceInput?: { text: string; node: Node };
  draftTimer?: number;
  autoTimer?: number;
  autoPaused?: boolean;
  hasDraft?: boolean;
}

interface Hooks {
  beforeSwitch(): void;
  sync(): void;
  preview(): void;
  edited(): void;
}

export class Documents {
  readonly tabs: Tab[] = [];
  active: Tab;
  private counter = 0;
  private busy = false;
  private saving = false;
  private warned = false;
  private closing = false;
  private previewLater = debounce(() => this.renderPreview(), 180);

  constructor(
    private editor: Editor,
    readonly source: SourceEditor,
    private scroll: HTMLElement,
    private prefs: Prefs,
    private hooks: Hooks,
  ) {
    this.active = this.makeTab('', null);
    this.tabs.push(this.active);
    this.editor.view.updateState(this.active.rich);
  }

  get name() { return this.active.name; }
  get path() { return this.active.path; }
  get dirty() { return this.active.dirty; }
  get mode() { return this.active.mode; }
  get inSource() { return this.mode !== 'rich'; }
  get anyDirty() { return this.tabs.some(tab => tab.dirty); }

  private makeTab(content: string, path: string | null): Tab {
    const text = normalize(content);
    const rich = markdownState(this.editor, text);
    if (!path) this.counter++;
    const name = path ? baseName(path) : this.counter === 1 ? '未命名' : '未命名 ' + this.counter;
    return {
      id: crypto.randomUUID(), path, name, mode: 'rich', dirty: false, rich,
      top: 0, sourceTop: 0, disk: content, savedNode: rich.doc, parsed: { text, node: rich.doc },
    };
  }

  /** Serialization for inactive rich tabs is captured before switching. */
  text(tab = this.active): string {
    if (tab.mode !== 'rich') return tab === this.active ? this.source.text : tab.source!.doc.toString();
    if (tab !== this.active) return tab.parsed.text;
    const node = this.editor.state.doc;
    if (!node.eq(tab.parsed.node)) {
      const text = tab.sourceInput?.node.eq(node) ? tab.sourceInput.text
        : tab.savedNode?.eq(node) ? normalize(tab.disk) : toMarkdown(this.editor);
      tab.parsed = { text, node };
    }
    return tab.parsed.text;
  }

  focus() {
    if (this.inSource) this.source.focus();
    else this.editor.view.focus();
  }

  changed() {
    const tab = this.active;
    const wasDirty = tab.dirty;
    tab.dirty = !tab.savedNode || (this.inSource
      ? this.source.text !== normalize(tab.disk)
      : !this.editor.state.doc.eq(tab.savedNode) || this.text() !== normalize(tab.disk));
    if (this.inSource) this.previewLater();
    this.schedule(tab);
    if (wasDirty !== tab.dirty) this.hooks.sync();
    this.hooks.edited();
  }

  renderPreview() {
    this.previewLater.cancel();
    if (!this.inSource) return;
    const tab = this.active;
    const text = this.source.text;
    if (tab.parsed.text === text) return;
    const rich = markdownState(this.editor, text);
    tab.rich = rich;
    tab.parsed = { text, node: rich.doc };
    tab.sourceInput = tab.parsed;
    if (text === normalize(tab.disk) && tab.savedNode) tab.savedNode = rich.doc;
    this.editor.view.updateState(rich);
    this.hooks.preview();
  }

  private capture() {
    this.renderPreview();
    const tab = this.active;
    if (tab.mode !== 'source') tab.top = this.scroll.scrollTop;
    tab.rich = this.editor.state;
    if (this.inSource) {
      tab.sourceTop = this.source.view.scrollDOM.scrollTop;
      tab.source = this.source.state;
    } else {
      const text = this.text();
      if (tab.source && tab.source.doc.toString() !== text) tab.source = undefined;
    }
  }

  private mount(tab: Tab) {
    this.active = tab;
    this.editor.setEditable(!this.inSource, false);
    this.editor.view.updateState(tab.rich);
    if (this.inSource) {
      this.source.view.setState(tab.source ?? this.source.newState(tab.parsed.text));
    }
    this.hooks.sync();
    this.focus();
    this.scroll.scrollTo({ top: tab.top, behavior: 'instant' });
    if (this.inSource) {
      this.source.view.requestMeasure();
      this.source.view.scrollDOM.scrollTop = tab.sourceTop;
    }
  }

  setMode(mode: ViewMode) {
    if (mode === this.mode) return;
    this.hooks.beforeSwitch();
    this.capture();
    this.active.mode = mode;
    this.mount(this.active);
  }

  async goToLine() {
    const lines = this.inSource ? this.source.state.doc.lines : this.text().split('\n').length;
    const result = await promptDialog({
      title: '跳转到源码行', icon: 'fileCode', label: '行号', confirmLabel: '跳转',
      initial: this.inSource ? String(this.source.cursor.line) : '',
      placeholder: '1 – ' + lines,
      hint: '共 ' + lines + ' 行' + (this.inSource ? '' : '，跳转时会打开双栏预览。'),
      validate: value => /^\d+$/.test(value.trim()) && Number(value) > 0 && Number(value) <= lines
        ? null : '请输入 1 到 ' + lines + ' 之间的整数',
    });
    if (!result) return;
    if (!this.inSource) this.setMode('split');
    this.source.jump(this.source.state.doc.line(Number(result.value)).from);
  }

  private activate(tab: Tab) {
    if (tab === this.active) return;
    this.hooks.beforeSwitch();
    this.capture();
    this.mount(tab);
  }

  select(index: number) {
    if (!this.busy && this.tabs[index]) this.activate(this.tabs[index]);
  }

  cycle(delta: number) {
    const n = this.tabs.length;
    this.select((this.tabs.indexOf(this.active) + delta + n) % n);
  }

  private add(tab: Tab, reuseBlank: boolean) {
    if (reuseBlank && this.tabs.length === 1 && !this.path && !this.dirty && !this.text()) this.tabs.pop();
    this.tabs.push(tab);
    this.activate(tab);
  }

  create() {
    if (!this.busy) this.add(this.makeTab('', null), false);
  }

  async open(files?: (File | string)[]) {
    if (this.busy) return;
    this.busy = true;
    try {
      for (const file of files ?? await pickDocuments()) {
        try {
          if (typeof file === 'string') {
            const existing = this.tabs.find(tab => tab.path && fileKey(tab.path) === fileKey(file));
            if (existing) { this.activate(existing); this.focus(); continue; }
          }
          const { content, path } = typeof file === 'string' ? await readFileAt(file) : {
            content: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer()),
            path: file.name,
          };
          this.add(this.makeTab(content, path), true);
          remember(path);
        } catch (error) { reportError('打开失败', error); }
      }
    } catch (error) { reportError('打开失败', error); }
    finally { this.busy = false; }
  }

  /** Used by the development test harness, without a file picker. */
  load(text: string) {
    this.add(this.makeTab(text, null), true);
  }

  private suggestedName(tab: Tab) {
    if (tab.path) return baseName(tab.path);
    const first = this.text(tab).match(/^#\s+(.+)$/m)?.[1].trim();
    const name = (first || tab.name).replace(/[\\/:*?"<>|]/g, '-').slice(0, 100);
    return /\.(md|markdown|mkd|mdown|txt)$/i.test(name) ? name : name + '.md';
  }

  private async destination(tab: Tab) {
    const name = this.suggestedName(tab);
    if (isTauri()) return pickSavePath('md', name);
    const result = await promptDialog({
      title: '另存为', icon: 'save', label: '文件名', initial: name, confirmLabel: '下载',
      validate: v => !v.trim() || /[\\/:*?"<>|]/.test(v) ? '请输入有效的文件名' : null,
    });
    if (!result) return null;
    const value = result.value.trim();
    return /\.(md|markdown|mdown|mkd|txt)$/i.test(value) ? value : value + '.md';
  }

  async save(as = false, tab = this.active, auto = false): Promise<boolean> {
    if (this.saving) return false;
    this.saving = true;
    window.clearTimeout(tab.autoTimer);
    try {
      const target = tab.path && !as ? tab.path : await this.destination(tab);
      if (!target) return false;
      if (isTauri() && this.tabs.some(t => t !== tab && t.path && fileKey(t.path) === fileKey(target))) {
        toast('此文件已在另一个标签页打开，请换一个文件名', { kind: 'error' });
        return false;
      }
      const text = this.text(tab);
      const node = tab.mode !== 'rich' && tab.parsed.text !== text
        ? markdownState(this.editor, text).doc
        : tab !== this.active ? tab.rich.doc : this.editor.state.doc;
      const format = (tab.disk.startsWith('\uFEFF') ? '\uFEFF' : '') +
        (tab.disk.includes('\r\n') ? text.replace(/\n/g, '\r\n') : text);
      const expected = tab.path && fileKey(tab.path) === fileKey(target) ? tab.disk : undefined;
      if (!await writeTextFile(target, format, undefined, expected)) {
        tab.autoPaused = true;
        if (auto) {
          toast(tab.name + ' 已在外部更改，自动保存已暂停。请手动保存以决定如何处理。', { kind: 'error', duration: 6000 });
          return false;
        }
        const action = await openModal({
          title: '磁盘上的文件已更改', icon: 'alert',
          body: '「' + tab.name + '」已被其他程序修改或移走。另存为可以保留两个版本。',
          actions: [
            { label: '覆盖磁盘版本', value: 'overwrite', kind: 'danger' },
            { label: '取消', value: 'cancel' },
            { label: '另存为', value: 'as', kind: 'primary', autofocus: true },
          ],
        });
        if (action === 'as') {
          this.saving = false;
          return await this.save(true, tab);
        }
        if (action !== 'overwrite') return false;
        await writeTextFile(target, format);
      }
      tab.path = target;
      tab.name = baseName(target);
      tab.disk = format;
      tab.savedNode = node;
      tab.dirty = this.text(tab) !== text;
      tab.autoPaused = false;
      this.schedule(tab);
      remember(target);
      this.hooks.sync();
      if (!auto) toast((isTauri() ? '已保存 ' : '已下载 ') + tab.name, { kind: 'success' });
      return !tab.dirty;
    } catch (error) {
      if (auto) tab.autoPaused = true;
      reportError(auto ? '自动保存已暂停' : '保存失败', error);
      return false;
    } finally { this.saving = false; }
  }

  private async confirm(tab: Tab): Promise<boolean> {
    if (!tab.dirty) return true;
    const action = await openModal({
      title: '保存更改？', icon: 'fileText',
      body: '「' + tab.name + '」有尚未保存的修改。放弃后将一并移除这份文档的本地草稿。',
      actions: [
        { label: '放弃更改', value: 'discard', kind: 'ghost' },
        { label: '取消', value: 'cancel' },
        { label: '保存', value: 'save', kind: 'primary', autofocus: true },
      ],
    });
    return action === 'discard' || (action === 'save' && await this.save(false, tab));
  }

  async close(tab = this.active) {
    if (this.busy || this.saving || isModalOpen()) return;
    this.busy = true;
    try {
      const index = this.tabs.indexOf(tab);
      if (index < 0 || !await this.confirm(tab)) return;
      await this.forget(tab);
      this.tabs.splice(index, 1);
      if (!this.tabs.length) this.tabs.push(this.makeTab('', null));
      if (tab === this.active) this.activate(this.tabs[Math.min(index, this.tabs.length - 1)]);
      else this.hooks.sync();
    } finally { this.busy = false; }
  }

  async confirmClose(): Promise<boolean> {
    if (this.busy || this.saving || isModalOpen()) return false;
    this.busy = true;
    try {
      for (const tab of [this.active, ...this.tabs.filter(t => t !== this.active)]) {
        if (!tab.dirty) continue;
        this.activate(tab);
        if (!await this.confirm(tab)) return false;
      }
      this.closing = true;
      await Promise.all(this.tabs.map(tab => this.forget(tab)));
      return true;
    } finally { this.busy = false; }
  }

  private warn() {
    if (this.warned) return;
    this.warned = true;
    toast('本地草稿存储不可用，请及时保存到文件', { kind: 'error' });
  }

  private async forget(tab: Tab) {
    window.clearTimeout(tab.draftTimer);
    window.clearTimeout(tab.autoTimer);
    if (tab.hasDraft) {
      try { await removeDraft(tab.id); tab.hasDraft = false; } catch { this.warn(); }
    }
  }

  private backup(tab: Tab) {
    window.clearTimeout(tab.draftTimer);
    if (!tab.dirty || !this.prefs.drafts) return;
    tab.hasDraft = true;
    void writeDraft({
      id: tab.id, owner: sessionId, name: tab.name, path: tab.path,
      updated: Date.now(), text: this.text(tab), mode: tab.mode,
    }).catch(() => this.warn());
  }

  private schedule(tab: Tab) {
    window.clearTimeout(tab.draftTimer);
    window.clearTimeout(tab.autoTimer);
    if (!tab.dirty || !this.prefs.drafts) void this.forget(tab);
    else tab.draftTimer = window.setTimeout(() => this.backup(tab), 650);
    if (tab.dirty && this.prefs.autoSave && tab.path && isTauri() && !tab.autoPaused) {
      tab.autoTimer = window.setTimeout(() => {
        if (this.saving || this.busy || isModalOpen()) this.schedule(tab);
        else void this.save(false, tab, true);
      }, 2500);
    }
  }

  prefsChanged() { this.tabs.forEach(tab => this.schedule(tab)); }
  flushDrafts() {
    if (!this.closing) this.tabs.forEach(tab => this.backup(tab));
  }

  async recover(manual = false) {
    if (!this.prefs.drafts) {
      if (manual) toast('请先在「设置 → 编辑与保存」中开启本地草稿');
      return;
    }
    try {
      const drafts = await availableDrafts();
      if (!drafts.length) {
        if (manual) toast('没有待恢复的草稿');
        return;
      }
      const action = await openModal({
        title: '找回未保存的草稿', icon: 'clock',
        body: [
          h('p', { class: 'modal-text', textContent: '发现 ' + drafts.length + ' 份草稿。恢复后会在新标签页打开副本，原文件保持不变。' }),
          h('ul', { class: 'draft-list' }, drafts.map(d => h('li', {
            textContent: d.name + ' · ' + new Date(d.updated).toLocaleString('zh-CN'), title: d.path,
          }))),
        ],
        actions: [
          { label: '删除草稿', value: 'discard', kind: 'ghost' },
          { label: '稍后', value: 'later' },
          { label: '恢复草稿', value: 'recover', kind: 'primary', autofocus: true },
        ],
      });
      if (action === 'discard') {
        await Promise.all(drafts.map(d => removeDraft(d.id)));
      } else if (action === 'recover') {
        for (const draft of drafts) {
          const tab = this.makeTab(draft.text, null);
          tab.id = draft.id;
          tab.name = draft.name.startsWith('恢复 - ') ? draft.name : '恢复 - ' + draft.name;
          tab.dirty = tab.hasDraft = true;
          tab.savedNode = null;
          tab.mode = draft.mode;
          this.add(tab, true);
          this.backup(tab);
        }
      }
    } catch { this.warn(); }
  }
}
