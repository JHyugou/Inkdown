import './styles/index.css';

import type { Editor } from '@tiptap/core';
import {
  createShortcutManager,
  reportError,
  runCommand,
  type ActionId,
  type CommandContext,
  type Origin,
} from './app/commands';
import { Documents } from './app/document';
import { clamp, debounce, h, icon } from './app/dom';
import { initMedia, resolveImages, waitForImages } from './app/media';
import { getWindowChrome, isTauri, onCloseRequested, startupFile } from './app/platform';
import { applyPrefs, loadPrefs, savePrefs } from './app/prefs';
import {
  applyTheme,
  currentTheme,
  cycleTheme,
  onThemeChange,
  storedTheme,
  themeLabel,
  toggleScheme,
} from './app/theme';
import { initContextMenu } from './app/ui/contextmenu';
import { createFind, installFind } from './app/ui/find';
import { commandPalette, createTabs } from './app/ui/navigation';
import { isModalOpen } from './app/ui/dialogs';
import { openExportDialog } from './app/ui/exportdialog';
import { createOutline } from './app/ui/outline';
import { openSettings } from './app/ui/settings';
import { createStatusbar } from './app/ui/statusbar';
import { createTableBar } from './app/ui/tablebar';
import { openThemePicker } from './app/ui/themepicker';
import { createTitlebar } from './app/ui/titlebar';
import { toast } from './app/ui/toast';
import { createToolbar } from './app/ui/toolbar';
import { initTooltips } from './app/ui/tooltip';
import { countText, createEditor, headingLines, readingMinutes } from './editor/editor';
import { SourceEditor } from './editor/source';
import { openMathDialog } from './editor/math-dialog';
import { buildHtml, exportHtmlFile, exportPdfFile } from './export';

/* ==================================================================
   Composition root
   ================================================================== */

function cursorPosition(editor: Editor): { line: number; column: number } {
  const { $from } = editor.state.selection;
  const blockStart = $from.depth > 0 ? $from.before(1) : $from.pos;
  let line = 1;
  editor.state.doc.forEach((_node, offset) => {
    if (offset < blockStart) line += 1;
  });
  let column = $from.parentOffset + 1;
  if ($from.parent.type.spec.code) {
    const text = $from.parent.textBetween(0, $from.parentOffset, '\n', '\ufffc');
    const lines = text.split('\n');
    line += lines.length - 1;
    column = lines[lines.length - 1].length + 1;
  }
  return { line, column };
}

function boot(): void {
  const root = document.getElementById('app') as HTMLElement;
  if (!root) return;

  const prefs = loadPrefs();
  applyPrefs(prefs);
  applyTheme(storedTheme());

  /* ---------- skeleton ---------- */

  const paperHead = h('div', { class: 'paper-head', 'aria-hidden': 'true' });
  const editorHost = h('div', { class: 'editor', id: 'editor' });
  const scroll = h(
    'div',
    { class: 'scroll', id: 'editor-scroll' },
    h('div', { class: 'paper', id: 'paper' }, paperHead, editorHost),
  );
  const sourceHost = h('section', { class: 'source-pane', 'aria-label': '源码' });
  const divider = h('div', {
    class: 'split-divider', role: 'separator', tabIndex: 0, 'aria-orientation': 'vertical', 'aria-label': '调整双栏宽度',
    'data-tip': '拖动调整宽度 · 双击重置',
  });
  const stage = h('main', { class: 'stage', id: 'stage' }, sourceHost, divider, scroll);
  const masthead = h('div', { class: 'masthead', 'aria-hidden': 'true' });
  const chrome = h('header', { class: 'chrome', id: 'chrome' });
  const workspace = h('div', { class: 'workspace', id: 'workspace' });
  root.append(chrome, workspace);

  /* ---------- editor ---------- */

  let focusMode = false;
  let syncDocument = () => undefined as void;
  let refresh = () => undefined as void;

  const editor = createEditor(editorHost, {
    onUpdate: () => { if (!doc.inSource) doc.changed(); },
    onSelection: () => refresh(),
    onMathClick: (kind, latex, pos) => { if (!doc.inSource) void editMath(kind, latex, pos); },
  });

  installFind(editor);
  const source: SourceEditor = new SourceEditor(
    sourceHost, () => doc.changed(), () => refresh(), text => headingLines(editor, text),
  );
  const doc: Documents = new Documents(editor, source, scroll, prefs, {
    beforeSwitch: () => { find.close(false); outline.reset(); },
    sync: () => syncDocument(),
    preview: () => {
      resolveImages(editor, doc.path);
      scheduleCounts();
      outline.update();
      syncScroll();
    },
    edited: () => {
      find.changed();
      if (!doc.inSource) {
        resolveImages(editor, doc.path);
        scheduleCounts();
        scheduleOutline();
      }
      refresh();
    },
  });
  const find = createFind(editor, doc, scroll);
  const tabs = createTabs(doc);
  const outline = createOutline(editor, scroll, doc);
  const insertImage = initMedia(editor, doc, outline.jump);

  /* ---------- shell ---------- */

  const shortcuts = createShortcutManager((action: ActionId, origin?: Origin) =>
    runCommand(ctx, action, origin),
  );

  const ctx: CommandContext = {
    editor,
    documents: doc,
    insertImage,
    search: replace => find.open(replace),
    palette: () => void commandPalette(ctx, shortcuts, outline.jump),
    isOutlineOpen: () => outlineOpen(),
    toggleOutline: () => {
      prefs.outline = !outlineOpen();
      prefs.outlineAuto = false;
      savePrefs(prefs);
      applyOutline();
    },
    isFocusOn: () => focusMode,
    toggleFocus: () => setFocus(!focusMode),
    openSettings: () => showSettings(),
    cycleTheme: (origin) => cycleTheme(origin),
    exportHtml: () => void runExportHtml(),
    exportPdf: () =>
      openExportDialog({
        onExport: async (options) => {
          await prepareExport();
          const done = await exportPdfFile(doc.name, options);
          if (done) toast('PDF 已导出', { kind: 'success' });
        },
      }),
    refresh: () => refresh(),
  };

  const titlebar = createTitlebar({
    ctx,
    shortcuts,
    onTheme: () => openThemePicker({ anchor: titlebar.themeButton, onMore: () => showSettings('appearance') }),
    onSettings: () => showSettings(),
  });
  const toolbar = createToolbar(ctx, shortcuts);
  titlebar.syncKeys();
  const tablebar = createTableBar(editor, scroll);
  const statusbar = createStatusbar({
    onZoom: (delta) => setZoom(prefs.zoom + delta),
    onZoomReset: () => setZoom(1),
    onCursor: () => void doc.goToLine(),
    onTheme: () => openThemePicker({ anchor: statusbar.themeButton, onMore: () => showSettings('appearance') }),
  });

  chrome.append(titlebar.el, masthead, tabs.el, toolbar.el, find.el);
  workspace.append(outline.el, stage);
  root.append(statusbar.el, tablebar.el);

  /* ---------- behaviours ---------- */

  /** True when the outline is showing; before the user chooses it follows the width. */
  function outlineOpen(): boolean {
    return prefs.outlineAuto ? window.innerWidth >= (doc.mode === 'split' ? 1140 : 800) : prefs.outline;
  }

  function applyOutline(): void {
    const open = outlineOpen();
    prefs.outline = open;
    if (outline.isOpen() !== open) outline.setOpen(open);
    root.classList.toggle('no-outline', !open);
  }

  function setFocus(on: boolean): void {
    if (focusMode === on) return;
    focusMode = on;
    root.classList.toggle('focus-mode', focusMode);
    if (on) toast('专注模式 · 按 Esc 退出', { duration: 2400 });
    else doc.focus();
  }

  function setZoom(value: number): void {
    prefs.zoom = Math.min(1.5, Math.max(0.8, Math.round(value * 10) / 10));
    applyPrefs(prefs);
    savePrefs(prefs);
    statusbar.setZoom(prefs.zoom);
  }

  function showSettings(tab?: 'appearance' | 'shortcuts'): void {
    openSettings({
      shortcuts,
      prefs,
      initialTab: tab,
      onPrefs: (next) => {
        applyPrefs(next);
        savePrefs(next);
        doc.prefsChanged();
        applyOutline();
        statusbar.setZoom(next.zoom);
      },
      onShortcuts: () => {
        toolbar.syncKeys();
        titlebar.syncKeys();
      },
    });
  }

  async function prepareExport() {
    doc.renderPreview();
    await waitForImages();
    const deadline = Date.now() + 8000;
    while (editor.view.dom.querySelector('.mermaid-status[data-kind="loading"]') && Date.now() < deadline) {
      await new Promise(resolve => window.setTimeout(resolve, 100));
    }
  }

  async function runExportHtml(): Promise<void> {
    try {
      await prepareExport();
      if (await exportHtmlFile(editor, doc.name)) toast('HTML 已导出', { kind: 'success' });
    } catch (error) {
      reportError('导出 HTML 失败', error);
    }
  }

  async function editMath(kind: 'inline' | 'block', latex: string, pos: number): Promise<void> {
    const next = await openMathDialog({
      title: kind === 'block' ? '编辑块级公式' : '编辑行内公式',
      initial: latex,
      block: kind === 'block',
    });
    if (next == null) return;
    const value = next.trim();
    if (!value) {
      if (kind === 'block') editor.commands.deleteBlockMath({ pos });
      else editor.commands.deleteInlineMath({ pos });
    } else if (kind === 'block') {
      editor.commands.updateBlockMath({ latex: value, pos });
    } else {
      editor.commands.updateInlineMath({ latex: value, pos });
    }
  }

  function renderChromeText(): void {
    const family = currentTheme().family;
    const now = new Date();
    const date = now.getFullYear() + ' 年 ' + (now.getMonth() + 1) + ' 月 ' + now.getDate() + ' 日';
    const weekday = '星期' + '日一二三四五六'[now.getDay()];
    paperHead.replaceChildren(
      h('span', { class: 'ph-side ph-left', textContent: family === 'swiss' ? '文档' : '第 1 版' }),
      h('span', {
        class: 'ph-center',
        textContent: family === 'swiss' ? doc.name : date + ' · ' + weekday,
      }),
      h('span', {
        class: 'ph-side ph-right',
        textContent: family === 'swiss' ? '№ 01' : 'Inkdown',
      }),
    );
    masthead.replaceChildren(
      h('span', { textContent: '第 1 版' }),
      h('span', { textContent: date + ' · ' + weekday }),
      h('span', { textContent: 'Inkdown' }),
    );
  }

  refresh = () => {
    toolbar.update();
    tablebar.update();
    const { line, column } = doc.inSource ? source.cursor : cursorPosition(editor);
    statusbar.setCursor(line, column);
    const { from, to } = editor.state.selection;
    const selection = doc.inSource ? source.selected : editor.state.doc.textBetween(from, to);
    statusbar.setSelection(selection ? Array.from(selection.replace(/\s/g, '')).length : 0);
  };

  syncDocument = () => {
    root.dataset.mode = doc.mode;
    applyOutline();
    tabs.sync();
    resolveImages(editor, doc.path);
    titlebar.setDocument(doc.name, doc.dirty, doc.path);
    statusbar.setFile(doc.path ?? doc.name);
    renderChromeText();
    outline.update();
    outline.track();
    const { words, chars } = countText(editor);
    statusbar.setCounts(words, chars, readingMinutes(words));
    refresh();
  };

  const scheduleCounts = debounce(() => {
    const { words, chars } = countText(editor);
    statusbar.setCounts(words, chars, readingMinutes(words));
  }, 180);
  const scheduleOutline = debounce(() => outline.update(), 240);

  /* ---------- events ---------- */

  // Focus mode hides the toolbar, so Esc is the way out.
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && focusMode && !event.isComposing && !isModalOpen()) setFocus(false);
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !isModalOpen() && ['=', '+', '-', '0'].includes(event.key)) {
      event.preventDefault();
      setZoom(event.key === '0' ? 1 : prefs.zoom + (event.key === '-' ? -0.1 : 0.1));
    }
  });
  stage.addEventListener('wheel', event => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    setZoom(prefs.zoom + (event.deltaY > 0 ? -0.1 : 0.1));
  }, { passive: false, capture: true });

  window.addEventListener(
    'resize',
    debounce(() => {
      if (prefs.outlineAuto) { applyOutline(); refresh(); }
    }, 160),
  );

  let scrollTick = false;
  scroll.addEventListener(
    'scroll',
    () => {
      if (scrollTick) return;
      scrollTick = true;
      requestAnimationFrame(() => {
        scrollTick = false;
        outline.track();
      });
    },
    { passive: true },
  );

  function syncScroll() {
    if (doc.mode === 'source') { outline.track(); return; }
    if (!prefs.syncScroll || doc.mode !== 'split') return;
    const el = source.view.scrollDOM;
    const sourceEnd = el.scrollHeight - el.clientHeight;
    if (sourceEnd <= 0) return;
    const previewEnd = scroll.scrollHeight - scroll.clientHeight;
    let top = previewEnd * el.scrollTop / sourceEnd;
    // Diagrams, long code blocks and tables have very different heights in
    // the two panes. Interpolate between nearby headings when possible.
    const anchors = source.headingPositions();
    const nodes = editor.view.dom.querySelectorAll('h1,h2,h3,h4,h5,h6');
    if (anchors.length && anchors.length === nodes.length) {
      const above = source.view.lineBlockAtHeight(el.scrollTop).from;
      const next = anchors.findIndex(pos => pos > above);
      const i = next === -1 ? anchors.length : next;
      const y = (n: number) => source.view.lineBlockAt(anchors[n]).top;
      const previewY = (n: number) => clamp(nodes[n].getBoundingClientRect().top -
        scroll.getBoundingClientRect().top + scroll.scrollTop - 24, 0, previewEnd);
      const from = i ? y(i - 1) : 0;
      const to = i < anchors.length && y(i) < sourceEnd ? y(i) : sourceEnd;
      const start = i && from > 0 ? previewY(i - 1) : 0;
      const end = to < sourceEnd ? previewY(i) : previewEnd;
      if (to > from) top = start + (end - start) * clamp((el.scrollTop - from) / (to - from), 0, 1);
    }
    scroll.scrollTo({ top, behavior: 'instant' });
  }
  source.view.scrollDOM.addEventListener('scroll', syncScroll, { passive: true });
  new ResizeObserver(() => {
    if (doc.mode === 'split') syncScroll();
  }).observe(editorHost);

  let ratio = 50;
  function resizeSplit(value: number) {
    ratio = clamp(value, 25, 75);
    stage.style.setProperty('--source-width', ratio + '%');
    divider.setAttribute('aria-valuenow', String(Math.round(ratio)));
  }
  divider.addEventListener('pointerdown', event => {
    event.preventDefault();
    divider.setPointerCapture(event.pointerId);
  });
  divider.addEventListener('pointermove', event => {
    if (!divider.hasPointerCapture(event.pointerId)) return;
    const rect = stage.getBoundingClientRect();
    resizeSplit((event.clientX - rect.left) * 100 / rect.width);
  });
  divider.addEventListener('dblclick', () => resizeSplit(50));
  divider.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      resizeSplit(ratio + (event.key === 'ArrowLeft' ? -5 : 5));
    }
  });
  resizeSplit(50);

  initContextMenu((target) => {
    const run = (action: ActionId) => () => runCommand(ctx, action);
    const key = (action: ActionId) => shortcuts.keyboardFor(action) ?? undefined;
    if (target.closest('.editor') && !doc.inSource) {
      const hasSelection = !editor.state.selection.empty;
      return [
        {
          label: '剪切',
          icon: 'cut',
          keys: 'Ctrl+X',
          disabled: !hasSelection,
          onSelect: () => document.execCommand('cut'),
        },
        {
          label: '复制',
          icon: 'copy',
          keys: 'Ctrl+C',
          disabled: !hasSelection,
          onSelect: () => document.execCommand('copy'),
        },
        {
          label: '粘贴',
          icon: 'paste',
          keys: 'Ctrl+V',
          onSelect: () => {
            navigator.clipboard
              .readText()
              .then((text) => {
                if (text) editor.chain().focus().insertContent(text).run();
              })
              .catch(() => toast('无法读取剪贴板，请用 Ctrl+V 粘贴', { kind: 'error' }));
          },
        },
        { label: '全选', icon: 'selectAll', keys: 'Ctrl+A', onSelect: () => editor.commands.selectAll() },
        { separator: true },
        { label: '查找和替换', icon: 'search', keys: key('replace'), onSelect: run('replace') },
        { label: '加粗', keys: key('bold'), onSelect: run('bold') },
        { label: '斜体', keys: key('italic'), onSelect: run('italic') },
        { label: '插入链接', icon: 'link', keys: key('link'), onSelect: run('link') },
        { separator: true },
        { label: '一级标题', keys: key('heading1'), onSelect: run('heading1') },
        { label: '二级标题', keys: key('heading2'), onSelect: run('heading2') },
        { label: '三级标题', keys: key('heading3'), onSelect: run('heading3') },
        { separator: true },
        { label: '切换主题', icon: 'palette', keys: key('theme'), onSelect: run('theme') },
        { label: '设置…', icon: 'settings', keys: key('settings'), onSelect: run('settings') },
      ];
    }
    return [
      { label: '查找和替换', icon: 'search', keys: key('replace'), onSelect: run('replace') },
      { label: '命令面板', icon: 'command', keys: key('commands'), onSelect: run('commands') },
      { separator: true },
      { label: '切换主题', icon: 'palette', keys: key('theme'), onSelect: run('theme') },
      {
        label: currentTheme().scheme === 'light' ? '切换到暗色' : '切换到亮色',
        icon: currentTheme().scheme === 'light' ? 'moon' : 'sun',
        onSelect: () => toggleScheme(),
      },
      { label: '设置…', icon: 'settings', keys: key('settings'), onSelect: run('settings') },
    ];
  });

  onThemeChange(() => {
    statusbar.setTheme(themeLabel());
    renderChromeText();
  });

  initTooltips();
  shortcuts.attach();

  /* ---------- native window ---------- */

  void (async () => {
    const win = await getWindowChrome();
    if (!win) {
      document.documentElement.classList.add('no-window');
      return;
    }
    const minimize = h(
      'button',
      { type: 'button', class: 'win-btn', 'aria-label': '最小化', 'data-tip': '最小化' },
      icon('min'),
    );
    const maximize = h(
      'button',
      { type: 'button', class: 'win-btn', 'aria-label': '最大化', 'data-tip': '最大化' },
      icon('max'),
    );
    const close = h(
      'button',
      { type: 'button', class: 'win-btn win-close', 'aria-label': '关闭', 'data-tip': '关闭' },
      icon('close'),
    );
    const setMaximized = (maximized: boolean) => {
      const tip = maximized ? '还原' : '最大化';
      maximize.replaceChildren(icon(maximized ? 'restore' : 'max'));
      maximize.dataset.tip = tip;
      maximize.setAttribute('aria-label', tip);
    };
    minimize.addEventListener('click', () => win.minimize());
    maximize.addEventListener('click', () => void win.toggleMaximize().then(setMaximized));
    close.addEventListener('click', () => win.close());
    titlebar.el.addEventListener('dblclick', (event) => {
      if ((event.target as HTMLElement).closest('button')) return;
      void win.toggleMaximize().then(setMaximized);
    });
    titlebar.windowControls.append(minimize, maximize, close);
    void win.isMaximized().then(setMaximized);
    await win.onResized(() => void win.isMaximized().then(setMaximized));
    await onCloseRequested(() => doc.confirmClose());
  })();

  if (!isTauri()) {
    window.addEventListener('beforeunload', (event) => {
      if (!doc.anyDirty) return;
      doc.flushDrafts();
      event.preventDefault();
      event.returnValue = '';
    });
  }

  /* ---------- go ---------- */

  if (import.meta.env.DEV) {
    // Dev-only handle for automated checks; stripped from production builds.
    (window as unknown as Record<string, unknown>).__mdreader = {
      editor,
      doc,
      ctx,
      load(markdown: string) {
        doc.load(markdown);
      },
      html: () => buildHtml(editor, doc.name, currentTheme().family),
    };
  }

  applyOutline();
  statusbar.setZoom(prefs.zoom);
  statusbar.setTheme(themeLabel());
  syncDocument();
  editor.commands.focus();

  /* ---------- file passed on the command line ---------- */

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) doc.flushDrafts();
  });
  void (async () => {
    const target = await startupFile().catch(() => null);
    if (target) await doc.open([target]);
    await doc.recover();
  })();
}

boot();
