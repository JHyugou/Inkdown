import type { Editor } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { closeHistory } from '@tiptap/pm/history';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Match } from '../../editor/source';
import type { Documents } from '../document';
import { debounce, h, icon } from '../dom';
import { isModalOpen } from './dialogs';
import { toast } from './toast';

const key = new PluginKey<DecorationSet>('inkdown-find');

export function installFind(editor: Editor) {
  editor.registerPlugin(new Plugin<DecorationSet>({
    key,
    state: {
      init: () => DecorationSet.empty,
      apply: (tr, value) => tr.getMeta(key) ?? (tr.docChanged ? DecorationSet.empty : value),
    },
    props: { decorations: state => key.getState(state) },
  }));
}

function collect(editor: Editor, docs: Documents, term: string, exact: boolean, word: boolean) {
  const hits: Match[] = [];
  if (!term) return hits;
  const literal = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const edge = '[\\p{L}\\p{N}_]';
  const pattern = new RegExp(word ? '(?<!' + edge + ')' + literal + '(?!' + edge + ')' : literal, exact ? 'gu' : 'giu');
  function scan(text: string, offset: number) {
    for (const match of text.matchAll(pattern)) {
      const from = offset + match.index!;
      hits.push({ from, to: from + match[0].length });
    }
  }
  if (docs.inSource) scan(docs.source.text, 0);
  else {
    // Contiguous text can have many marks. Do not match across an atom
    // (math, hard break) or join different paragraphs and table cells.
    editor.state.doc.descendants((node, pos) => {
      if (!node.isTextblock) return true;
      let run = '';
      let start = pos + 1;
      node.forEach((child, offset) => {
        if (child.isText) run += child.text;
        else {
          scan(run, start);
          run = '';
          start = pos + 1 + offset + child.nodeSize;
        }
      });
      scan(run, start);
      return false;
    });
  }
  return hits;
}

export function createFind(editor: Editor, docs: Documents, scroll: HTMLElement) {
  const input = (name: string) => h('input', {
    class: 'find-input', placeholder: name, 'aria-label': name, type: 'text', autocomplete: 'off', spellcheck: 'false',
  });
  const query = input('查找内容');
  const replacement = input('替换为');
  const status = h('span', { class: 'find-status', role: 'status' });
  const button = (label: string, content: Node | string, action: () => void) =>
    h('button', { type: 'button', class: 'find-btn', 'aria-label': label, 'data-tip': label, onclick: action }, content);
  let hits: Match[] = [];
  let index = -1;
  let exact = false;
  let word = false;
  const next = button('下一处 · Enter', icon('chevronDown'), () => go(1));
  const prev = button('上一处 · Shift+Enter', icon('up'), () => go(-1));
  const matchCase = button('区分大小写', 'Aa', () => {
    exact = !exact;
    matchCase.setAttribute('aria-pressed', String(exact));
    scan();
  });
  const wholeWord = button('全词匹配', 'ab', () => {
    word = !word;
    wholeWord.setAttribute('aria-pressed', String(word));
    scan();
  });
  wholeWord.classList.add('word-match');
  const replace = button('替换当前匹配', '替换', () => apply(false));
  const all = button('替换全部匹配', '全部替换', () => apply(true));
  const replaceRow = h('div', { class: 'find-line replace-line', hidden: true }, icon('replace'), replacement, replace, all);
  const expand = button('展开或收起替换', icon('chevronRight'), () => {
    toggle(!!replaceRow.hidden);
    (replaceRow.hidden ? query : replacement).focus();
  });
  const el = h('div', { class: 'find-bar', role: 'search', hidden: true, 'aria-label': '文档内查找' },
    h('div', { class: 'find-line' }, expand, icon('search'), query, status, matchCase, wholeWord,
      prev, next, button('关闭查找 · Esc', icon('close'), () => close())),
    replaceRow,
  );

  const edited = debounce(() => { if (!el.hidden) scan(false); }, 80);
  function paint(reveal: boolean) {
    status.textContent = !query.value ? '' : hits.length ? (index + 1) + ' / ' + hits.length : '无结果';
    status.classList.toggle('miss', !!query.value && !hits.length);
    next.disabled = prev.disabled = replace.disabled = all.disabled = !hits.length;
    if (docs.inSource) {
      docs.source.mark(hits, index, reveal);
      return;
    }
    const { state, view } = editor;
    const active = hits[index];
    const markers = hits.map(({ from, to }, i) =>
      Decoration.inline(from, to, { class: i === index ? 'find-hit current' : 'find-hit' }));
    const tr = state.tr.setMeta(key, DecorationSet.create(state.doc, markers)).setMeta('addToHistory', false);
    if (active && reveal) tr.setSelection(TextSelection.create(state.doc, active.from, active.to));
    view.dispatch(tr);
    if (active && reveal) {
      const rect = view.coordsAtPos(active.from);
      const box = scroll.getBoundingClientRect();
      if (rect.top < box.top + 24 || rect.bottom > box.bottom - 24) {
        scroll.scrollBy({ top: rect.top - box.top - box.height / 2, behavior: 'instant' });
      }
    }
  }

  function scan(reveal = true, start?: number) {
    edited.cancel();
    hits = collect(editor, docs, query.value, exact, word);
    const from = start ?? (docs.inSource ? docs.source.selection.from : editor.state.selection.from);
    index = hits.findIndex(hit => hit.from >= from);
    if (index < 0 && hits.length) index = 0;
    paint(reveal);
  }

  function go(delta: number) {
    if (!hits.length) { scan(); return; }
    index = (index + delta + hits.length) % hits.length;
    paint(true);
  }

  function apply(every: boolean) {
    const current = hits[index];
    if (!current) return;
    const ranges = every ? hits : [current];
    const text = replacement.value;
    if (docs.inSource) docs.source.replace(ranges, text);
    else {
      const tr = closeHistory(editor.state.tr);
      for (let i = ranges.length - 1; i >= 0; i--) {
        tr.insertText(text, ranges[i].from, ranges[i].to);
      }
      editor.view.dispatch(tr);
      editor.view.dispatch(closeHistory(editor.state.tr));
    }
    if (every) toast('已替换 ' + ranges.length + ' 处，可撤销', { kind: 'success' });
    scan(true, every ? 0 : current.from + text.length);
  }

  function toggle(value: boolean) {
    replaceRow.hidden = !value;
    expand.setAttribute('aria-expanded', String(value));
  }

  function open(withReplace: boolean) {
    const { from, to } = editor.state.selection;
    const selected = docs.inSource ? docs.source.selected : editor.state.doc.textBetween(from, to, '\n', '\n');
    if (selected && selected.length <= 256 && !/[\r\n]/.test(selected) && !el.contains(document.activeElement)) {
      query.value = selected;
    }
    el.hidden = false;
    toggle(withReplace);
    query.focus();
    query.select();
    scan();
  }

  function close(focus = true) {
    if (el.hidden) return;
    edited.cancel();
    el.hidden = true;
    hits = [];
    index = -1;
    paint(false);
    if (focus) docs.focus();
  }

  query.addEventListener('input', () => scan());
  el.addEventListener('keydown', event => {
    if (event.isComposing || event.key !== 'Enter' || event.target instanceof HTMLButtonElement) return;
    event.preventDefault();
    if (event.target === replacement) apply(event.ctrlKey || event.metaKey);
    else go(event.shiftKey ? -1 : 1);
  });
  window.addEventListener('keydown', event => {
    if (isModalOpen() || event.isComposing || event.defaultPrevented || el.hidden) return;
    if (event.key === 'Escape') {
      if (document.querySelector('.popover')) return;
      event.preventDefault();
      event.stopPropagation();
      close();
    }
    if (event.key === 'F3') { event.preventDefault(); go(event.shiftKey ? -1 : 1); }
  }, true);
  return {
    el, open, close,
    changed() {
      if (el.hidden) return;
      hits = [];
      index = -1;
      edited();
    },
  };
}
