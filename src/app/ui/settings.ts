import { h, icon } from '../dom';
import {
  COMMANDS,
  comboFromKeyboardEvent,
  mouseLabel,
  type ActionId,
  type ShortcutManager,
} from '../commands';
import type { Align, Prefs, Width } from '../prefs';
import { applyTheme, currentTheme, onThemeChange } from '../theme';
import { schemeSwitch, segmented, stepper, switchControl, themeCards } from './controls';
import { openModal, type ModalApi } from './dialogs';
import { isTauri } from '../platform';
import { clearRecent } from '../document';
import { toast } from './toast';

/* ------------------------------------------------------------------ */
/* Settings: appearance, files and customisable shortcuts             */
/* ------------------------------------------------------------------ */

export interface SettingsOptions {
  shortcuts: ShortcutManager;
  prefs: Prefs;
  onPrefs(prefs: Prefs): void;
  onShortcuts(): void;
  initialTab?: 'appearance' | 'shortcuts';
}

const MODIFIER_KEYS = new Set(['Control', 'Shift', 'Alt', 'Meta']);
const DEFAULT_HINT =
  '点击快捷键即可重新绑定，点旁边的 × 解绑。更改立即生效并自动保存。按 Esc 取消录入。';

export function openSettings(opts: SettingsOptions): void {
  const { shortcuts: manager, prefs } = opts;

  /* ---------- appearance ---------- */

  const cards = themeCards({
    onPick: (family, origin) =>
      applyTheme({ family, scheme: currentTheme().scheme }, origin),
  });
  const scheme = schemeSwitch({
    onChange: (value, origin) =>
      applyTheme({ family: currentTheme().family, scheme: value }, origin),
  });
  const zoom = stepper({
    value: Math.round(prefs.zoom * 100),
    min: 80,
    max: 150,
    step: 10,
    format: (value) => value + '%',
    label: '编辑区缩放',
    onChange: (value) => {
      prefs.zoom = value / 100;
      opts.onPrefs(prefs);
    },
  });
  const motion = switchControl({
    checked: prefs.motion,
    label: '界面动画',
    onChange: (value) => {
      prefs.motion = value;
      opts.onPrefs(prefs);
    },
  });
  const outline = switchControl({
    checked: prefs.outline,
    label: '显示文档大纲',
    onChange: (value) => {
      prefs.outline = value;
      prefs.outlineAuto = false;
      opts.onPrefs(prefs);
    },
  });

  const align = segmented<Align>({
    options: [
      { value: 'auto', label: '跟随主题' },
      { value: 'left', label: '靠左' },
      { value: 'center', label: '居中' },
    ],
    value: prefs.align,
    label: '文本对齐',
    onChange: (value) => {
      prefs.align = value;
      opts.onPrefs(prefs);
    },
  });
  const width = segmented<Width>({
    options: [
      { value: 'auto', label: '跟随主题' },
      { value: 'narrow', label: '窄' },
      { value: 'medium', label: '标准' },
      { value: 'wide', label: '宽' },
      { value: 'full', label: '全宽' },
    ],
    value: prefs.width,
    label: '铺展宽度',
    onChange: (value) => {
      prefs.width = value;
      opts.onPrefs(prefs);
    },
  });

  const row = (title: string, desc: string, control: HTMLElement) =>
    h(
      'div',
      { class: 'row' },
      h(
        'div',
        { class: 'row-text' },
        h('div', { class: 'row-title', textContent: title }),
        h('div', { class: 'row-desc', textContent: desc }),
      ),
      control,
    );

  const appearance = h(
    'div',
    { class: 'panel', 'data-panel': 'appearance', role: 'tabpanel' },
    h(
      'div',
      { class: 'set-block' },
      h('div', { class: 'set-label', textContent: '主题风格' }),
      cards.el,
    ),
    row('明暗模式', '每套主题都有亮色与暗色两种形态', scheme.el),
    row('编辑区缩放', '调整正文字号，范围 80% – 150%', zoom.el),
    row('文本对齐', '正文列靠左或居中显示', align.el),
    row('铺展宽度', '正文列的宽度', width.el),
    row('界面动画', '关闭后所有过渡与动效立即完成', motion.el),
    row('文档大纲', '在编辑区左侧显示标题目录', outline.el),
  );

  const option = (key: 'drafts' | 'autoSave' | 'syncScroll', title: string, hint: string) =>
    row(title, hint, switchControl({
      checked: prefs[key], label: title,
      onChange: value => { prefs[key] = value; opts.onPrefs(prefs); },
    }).el);
  const files = h('div', { class: 'panel', 'data-panel': 'files', role: 'tabpanel' },
    option('drafts', '本地草稿', '暂停输入后备份未保存的内容。关闭此项会清除当前标签页的草稿。'),
    isTauri() ? option('autoSave', '自动保存文件', '停止编辑 2.5 秒后写回已有文件。未命名文档仍需手动保存。') : null,
    option('syncScroll', '双栏同步滚动', '滚动源码时，让右侧预览跟随阅读进度。'),
    isTauri() ? row('最近打开', '仅清除本机保存的路径记录，文件将保留。',
      h('button', { class: 'btn', type: 'button', textContent: '清除记录', onclick: () => {
        clearRecent();
        toast('已清除最近打开记录');
      } })) : null,
  );

  /* ---------- shortcuts ---------- */

  const hint = h('p', { class: 'set-hint', textContent: DEFAULT_HINT });
  const tbody = h('tbody');
  let capture: { action: ActionId; kind: 'keyboard' | 'mouse' } | null = null;
  let stopCapture: (() => void) | null = null;
  let modalApi: ModalApi | null = null;

  const showHint = (message: string, isError = false) => {
    hint.textContent = message;
    hint.classList.toggle('is-error', isError);
  };

  const setBinding = (action: ActionId, kind: 'keyboard' | 'mouse', value: string | number | null) => {
    const bindings = manager.getBindings();
    bindings[action] = { ...bindings[action], [kind]: value };
    manager.setBindings(bindings);
    opts.onShortcuts();
  };

  const endCapture = () => {
    stopCapture?.();
    stopCapture = null;
    capture = null;
    modalApi?.suspendKeys(false);
  };

  const startCapture = (action: ActionId, kind: 'keyboard' | 'mouse') => {
    endCapture();
    capture = { action, kind };
    modalApi?.suspendKeys(true);
    const label = COMMANDS.find((command) => command.id === action)?.label ?? '';
    showHint(
      kind === 'keyboard'
        ? '正在为「' + label + '」设置键盘快捷键 — 请按下新组合键（Esc 取消）'
        : '正在为「' + label + '」设置鼠标侧键 — 请点按侧键（点其他按键取消）',
    );
    renderShortcuts();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        endCapture();
        showHint(DEFAULT_HINT);
        renderShortcuts();
        return;
      }
      if (MODIFIER_KEYS.has(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      const combo = comboFromKeyboardEvent(event);
      if (!combo) return;
      if (!/^(Ctrl|Shift|Alt)\+/.test(combo)) {
        showHint('键盘快捷键需要至少一个修饰键（Ctrl / Shift / Alt）。', true);
        return;
      }
      const clash = COMMANDS.find(
        (command) => command.id !== action && manager.keyboardFor(command.id) === combo,
      );
      if (clash) {
        showHint('「' + combo + '」已被「' + clash.label + '」占用，请换一个组合。', true);
        return;
      }
      setBinding(action, 'keyboard', combo);
      endCapture();
      showHint(DEFAULT_HINT);
      renderShortcuts();
    };

    const onMouse = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.button !== 3 && event.button !== 4) {
        endCapture();
        showHint(DEFAULT_HINT);
        renderShortcuts();
        return;
      }
      const clash = COMMANDS.find(
        (command) => command.id !== action && manager.mouseFor(command.id) === event.button,
      );
      if (clash) {
        showHint('该侧键已被「' + clash.label + '」占用，请换一个侧键。', true);
        return;
      }
      setBinding(action, 'mouse', event.button);
      endCapture();
      showHint(DEFAULT_HINT);
      renderShortcuts();
    };

    window.addEventListener('keydown', onKey, true);
    window.addEventListener('mousedown', onMouse, true);
    stopCapture = () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('mousedown', onMouse, true);
    };
  };

  const chip = (action: ActionId, kind: 'keyboard' | 'mouse'): HTMLElement => {
    const capturing = capture?.action === action && capture.kind === kind;
    const value = kind === 'keyboard' ? manager.keyboardFor(action) : manager.mouseFor(action);
    const text = capturing
      ? kind === 'keyboard'
        ? '按下组合键…'
        : '点按侧键…'
      : kind === 'keyboard'
        ? (value ?? '未设置')
        : mouseLabel(typeof value === 'number' ? value : null);
    const button = h('button', {
      type: 'button',
      class: 'chip' + (capturing ? ' is-capturing' : value == null ? ' is-empty' : ''),
      textContent: text,
    });
    button.addEventListener('click', () => startCapture(action, kind));
    const wrap = h('div', { class: 'chip-wrap' }, button);
    if (value != null && !capturing) {
      const clear = h(
        'button',
        { type: 'button', class: 'chip-clear', 'aria-label': '清除绑定', 'data-tip': '清除' },
        icon('close'),
      );
      clear.addEventListener('click', () => {
        setBinding(action, kind, null);
        renderShortcuts();
      });
      wrap.append(clear);
    }
    return wrap;
  };

  const renderShortcuts = () => {
    // Rebuilding the rows collapses the scroller for an instant; keep its place.
    const scrollTop = tbody.closest('.sc-scroll')?.scrollTop ?? 0;
    tbody.replaceChildren(
      ...COMMANDS.map((command) =>
        h(
          'tr',
          null,
          h('td', { class: 'sc-label', textContent: command.label }),
          h('td', null, chip(command.id, 'keyboard')),
          h('td', null, chip(command.id, 'mouse')),
        ),
      ),
    );
    const scroller = tbody.closest('.sc-scroll');
    if (scroller) scroller.scrollTop = scrollTop;
  };
  renderShortcuts();

  const resetButton = h('button', {
    type: 'button',
    class: 'btn btn-ghost',
    textContent: '恢复默认快捷键',
  });
  resetButton.addEventListener('click', () => {
    endCapture();
    manager.resetToDefaults();
    opts.onShortcuts();
    showHint(DEFAULT_HINT);
    renderShortcuts();
  });

  const shortcutsPanel = h(
    'div',
    { class: 'panel', 'data-panel': 'shortcuts', role: 'tabpanel' },
    hint,
    h(
      'div',
      { class: 'sc-scroll' },
      h(
        'table',
        { class: 'sc-table' },
        h(
          'thead',
          null,
          h(
            'tr',
            null,
            h('th', { textContent: '功能' }),
            h('th', { textContent: '键盘快捷键' }),
            h('th', { textContent: '鼠标侧键' }),
          ),
        ),
        tbody,
      ),
    ),
  );

  /* ---------- tabs ---------- */

  const labels = { appearance: '外观', files: '编辑与保存', shortcuts: '快捷键' };
  type Section = keyof typeof labels;
  const tabs = (Object.keys(labels) as Section[]).map((id) =>
    h(
      'button',
      {
        type: 'button',
        class: 'tab',
        role: 'tab',
        'data-tab': id,
        'aria-selected': 'false',
      },
      h('span', { textContent: labels[id] }),
      h('i', { class: 'tab-ink', 'aria-hidden': 'true' }),
    ),
  );
  const panels = [appearance, files, shortcutsPanel];

  const showTab = (id: Section) => {
    tabs.forEach((tab) => tab.setAttribute('aria-selected', String(tab.dataset.tab === id)));
    panels.forEach((panel) => panel.classList.toggle('is-on', panel.dataset.panel === id));
    resetButton.hidden = id !== 'shortcuts';
  };
  tabs.forEach((tab) =>
    tab.addEventListener('click', () => showTab(tab.dataset.tab as Section)),
  );

  const stopTheme = onThemeChange(() => {
    cards.sync();
    scheme.sync();
  });

  void openModal({
    title: '设置',
    icon: 'settings',
    className: 'settings-modal',
    width: '720px',
    body: h('div', { class: 'settings' }, h('div', { class: 'tabs', role: 'tablist' }, tabs), panels),
    actions: [
      { label: '完成', value: 'done', kind: 'primary', autofocus: true },
    ],
    onMount: (api: ModalApi) => {
      modalApi = api;
      api.foot.prepend(resetButton);
    },
  }).then(() => {
    endCapture();
    stopTheme();
  });

  showTab(opts.initialTab ?? 'appearance');
}
