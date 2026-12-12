import { EditorState, StateEffect, StateField, type Extension } from '@codemirror/state';
import {
  Decoration, EditorView, highlightActiveLine, highlightActiveLineGutter,
  keymap, lineNumbers, type DecorationSet,
} from '@codemirror/view';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { defaultKeymap, history, historyKeymap, indentWithTab, redo, redoDepth, undo, undoDepth } from '@codemirror/commands';
import { tags } from '@lezer/highlight';
import type { ActionId } from '../app/commands';
import { MERMAID_TEMPLATE } from './mermaid';
import { promptDialog } from '../app/ui/dialogs';

export type ViewMode = 'rich' | 'split' | 'source';
export type SourceState = EditorState;
export interface Match { from: number; to: number }

const highlight = HighlightStyle.define([
  { tag: tags.heading, color: 'var(--accent)', fontWeight: '700' },
  { tag: tags.strong, fontWeight: '700' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
  { tag: [tags.url, tags.link], color: 'var(--accent)', textDecoration: 'underline' },
  { tag: [tags.monospace, tags.processingInstruction], color: 'var(--text-2)', backgroundColor: 'var(--surface-2)' },
  { tag: [tags.quote, tags.comment], color: 'var(--text-2)', fontStyle: 'italic' },
  { tag: [tags.list, tags.meta], color: 'var(--accent)' },
]);

const highlightMatches = StateEffect.define<DecorationSet>();
const matches = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    for (const effect of tr.effects) if (effect.is(highlightMatches)) return effect.value;
    return tr.docChanged ? Decoration.none : value;
  },
  provide: field => EditorView.decorations.from(field),
});

const wrappers = {
  bold: '**', italic: '*', strike: '~~', code: '`',
};

export class SourceEditor {
  readonly view: EditorView;
  private readonly extensions: Extension[];

  private readonly headings = new WeakMap<EditorState['doc'], number[]>();

  constructor(
    parent: HTMLElement, onEdit: () => void, onSelection: () => void,
    private headingLines: (text: string) => number[],
  ) {
    this.extensions = [
      markdown({ base: markdownLanguage }),
      syntaxHighlighting(highlight), history(), matches, lineNumbers(),
      highlightActiveLineGutter(), highlightActiveLine(), EditorView.lineWrapping,
      EditorView.contentAttributes.of({ 'aria-label': 'Markdown 源码', spellcheck: 'false' }),
      keymap.of([indentWithTab, ...historyKeymap, ...defaultKeymap]),
      EditorView.updateListener.of(update => {
        if (update.docChanged) onEdit();
        if (update.selectionSet) onSelection();
      }),
    ];
    this.view = new EditorView({ parent, state: this.newState('') });
  }

  newState(doc: string): EditorState {
    return EditorState.create({ doc, extensions: this.extensions });
  }

  get state() { return this.view.state; }
  get text() { return this.state.doc.toString(); }
  get selection() { return this.state.selection.main; }
  get selected() { return this.state.sliceDoc(this.selection.from, this.selection.to); }
  get cursor() {
    const { head } = this.selection;
    const line = this.state.doc.lineAt(head);
    return { line: line.number, column: head - line.from + 1 };
  }

  focus() { this.view.focus(); }

  jump(pos: number) {
    this.view.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'center' }) });
    this.focus();
  }

  headingPositions(): number[] {
    const { doc } = this.state;
    const cached = this.headings.get(doc);
    if (cached) return cached;
    const positions = this.headingLines(this.text).map(n => doc.line(n).from);
    this.headings.set(doc, positions);
    return positions;
  }

  mark(ranges: Match[], active: number, reveal: boolean) {
    const marks = ranges.map(({ from, to }, i) =>
      Decoration.mark({ class: i === active ? 'find-hit current' : 'find-hit' }).range(from, to));
    const selected = ranges[active];
    this.view.dispatch({
      effects: [
        highlightMatches.of(Decoration.set(marks)),
        ...(reveal && selected ? [EditorView.scrollIntoView(selected.from, { y: 'center' })] : []),
      ],
      ...(reveal && selected ? { selection: { anchor: selected.from, head: selected.to } } : {}),
    });
  }

  replace(ranges: Match[], text: string) {
    this.view.dispatch({
      changes: ranges.map(({ from, to }) => ({ from, to, insert: text })),
      userEvent: 'input.replace',
    });
  }

  insert(text: string, start = text.length, end = start, range: Match = this.selection) {
    this.view.dispatch({
      changes: { from: range.from, to: range.to, insert: text },
      selection: { anchor: range.from + start, head: range.from + end },
      scrollIntoView: true,
      userEvent: 'input.format',
    });
    this.focus();
  }

  canRun(id: ActionId) {
    if (id === 'undo') return undoDepth(this.state) > 0;
    if (id === 'redo') return redoDepth(this.state) > 0;
    return true;
  }

  async run(id: ActionId) {
    const { from, to } = this.selection;
    const selected = this.selected;
    const wrap = (before: string, after = before, content = selected) =>
      this.insert(before + content + after, before.length, before.length + content.length);
    if (id in wrappers) {
      const marker = wrappers[id as keyof typeof wrappers];
      const n = marker.length;
      if (from >= n && this.state.sliceDoc(from - n, from) === marker && this.state.sliceDoc(to, to + n) === marker) {
        this.insert(selected, 0, selected.length, { from: from - n, to: to + n });
      } else wrap(marker);
      return;
    }
    if (id.startsWith('heading') || ['bulletList', 'orderedList', 'taskList', 'blockquote'].includes(id)) {
      const doc = this.state.doc;
      const start = doc.lineAt(from).from;
      const end = doc.lineAt(Math.max(from, to - 1)).to;
      const lines = doc.sliceString(start, end).split('\n');
      const heading = id.startsWith('heading');
      const previous = heading ? /^#{1,6}\s+/ : /^(?:[-*+]\s+(?:\[[ xX]\]\s+)?|\d+\.\s+|>\s?)/;
      const prefix = (i: number) => heading ? '#'.repeat(Number(id.slice(-1))) + ' '
        : id === 'bulletList' ? '- ' : id === 'orderedList' ? (i + 1) + '. ' : id === 'taskList' ? '- [ ] ' : '> ';
      const remove = lines.every((line, i) => line.match(previous)?.[0] === prefix(i));
      const text = lines.map((line, i) => (remove ? '' : prefix(i)) + line.replace(previous, '')).join('\n');
      this.insert(text, from === to ? text.length : 0, text.length, { from: start, to: end });
      return;
    }
    switch (id) {
      case 'undo': undo(this.view); this.focus(); break;
      case 'redo': redo(this.view); this.focus(); break;
      case 'codeBlock': wrap('```\n', '\n```'); break;
      case 'math': wrap('$$\n', '\n$$'); break;
      case 'table': this.insert('\n| 列一 | 列二 | 列三 |\n| --- | --- | --- |\n|  |  |  |\n'); break;
      case 'mermaid': wrap('```mermaid\n', '\n```', selected || MERMAID_TEMPLATE); break;
      case 'horizontalRule': this.insert('\n\n---\n\n'); break;
      case 'link': {
        const result = await promptDialog({
          title: '插入链接', label: '链接地址', icon: 'link', initial: 'https://', confirmLabel: '插入',
          validate: text => /^(https?:\/\/|mailto:|tel:|#|\.{1,2}\/)\S+/i.test(text.trim()) ? null : '请输入完整网址或相对路径',
        });
        if (result) wrap('[', '](' + result.value.trim().replace(/([()])/g, '\\$1') + ')', selected || '链接文字');
        break;
      }
    }
  }
}
