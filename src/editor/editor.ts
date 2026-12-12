import { createDocument, Editor } from '@tiptap/core';
import { EditorState } from '@tiptap/pm/state';
import type { Node } from '@tiptap/pm/model';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from 'tiptap-markdown';
import { DocumentImage } from '../app/media';
import Placeholder from '@tiptap/extension-placeholder';
import TableRow from '@tiptap/extension-table-row';
import TableHeader from '@tiptap/extension-table-header';
import TableCell from '@tiptap/extension-table-cell';
import TaskItem from '@tiptap/extension-task-item';
import { BoldMd, HardBreakMd, ItalicMd, StrikeMd, TableMd, TaskListMd } from './markdown-fixes';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { common, createLowlight } from 'lowlight';
import { InlineMathMd, BlockMathMd } from './math';
import { Mermaid } from './mermaid';
import { MarkdownInputRules } from './input-rules';
import { codeView } from './code-view';
import { FrontMatter } from './front-matter';

const lowlight = createLowlight(common);

/** Code block that also lets Enter on an empty last line leave the block. */
const CodeBlockMd = CodeBlockLowlight.extend({
  addNodeView() { return codeView; },
  addStorage() {
    return {
      markdown: {
        serialize(state: any, node: Node) {
          const text = node.textContent;
          const ticks = text.match(/`{3,}/g) ?? [];
          const fence = '`'.repeat(ticks.reduce((n, run) => Math.max(n, run.length + 1), 3));
          state.write(fence + (node.attrs.language || '') + '\n');
          state.text(text, false);
          if (text) state.write('\n');
          state.write(fence);
          state.closeBlock(node);
        },
      },
    };
  },
  addKeyboardShortcuts() {
    return {
      ...(this.parent?.() as Record<string, () => boolean> | undefined),
      Enter: () => {
        const { $from, empty } = this.editor.state.selection;
        if (!empty || $from.parent.type.name !== this.name) return false;
        const before = $from.parent.textBetween(0, $from.parentOffset, '\n', '\ufffc');
        if (!before.endsWith('\n') || $from.parentOffset !== $from.parent.content.size) return false;
        return this.editor.commands.exitCode();
      },
    };
  },
});

export interface EditorHooks {
  onUpdate?: (editor: Editor) => void;
  onSelection?: (editor: Editor) => void;
  onMathClick?: (kind: 'inline' | 'block', latex: string, pos: number) => void;
}

/** Create and mount the WYSIWYG Markdown editor. */
export function createEditor(element: HTMLElement, hooks: EditorHooks = {}): Editor {
  return new Editor({
    element,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4, 5, 6] },
        codeBlock: false,
        hardBreak: false,
        bold: false,
        italic: false,
        strike: false,
        underline: false,
        link: {
          openOnClick: false,
          autolink: true,
          HTMLAttributes: { rel: 'noopener noreferrer nofollow' },
        },
      }),
      Markdown.configure({
        html: false,
        tightLists: true,
        bulletListMarker: '-',
        linkify: true,
        breaks: true,
        transformPastedText: true,
        transformCopiedText: true,
      }),
      FrontMatter,
      DocumentImage.configure({ inline: false, allowBase64: true }),
      Placeholder.configure({
        placeholder: '开始书写…  输入 # 加空格创建标题，- 加空格创建列表',
      }),
      TableMd.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      TaskListMd,
      TaskItem.configure({ nested: true }),
      HardBreakMd,
      BoldMd,
      ItalicMd,
      StrikeMd,
      CodeBlockMd.configure({ lowlight, enableTabIndentation: true, tabSize: 2 }),
      MarkdownInputRules,
      InlineMathMd.configure({
        katexOptions: { displayMode: false, throwOnError: false },
        onClick: (node, pos) => hooks.onMathClick?.('inline', String(node.attrs.latex ?? ''), pos),
      }),
      BlockMathMd.configure({
        katexOptions: { displayMode: true, throwOnError: false },
        onClick: (node, pos) => hooks.onMathClick?.('block', String(node.attrs.latex ?? ''), pos),
      }),
      Mermaid,
    ],
    content: '',
    editorProps: {
      attributes: {
        class: 'tiptap-content',
        'aria-label': 'Markdown 编辑器',
        spellcheck: 'false',
      },
    },
    onUpdate: ({ editor: instance }) => hooks.onUpdate?.(instance),
    onSelectionUpdate: ({ editor: instance }) => hooks.onSelection?.(instance),
  });
}

/** Serialize the current editor content to Markdown. */
export function toMarkdown(editor: Editor): string {
  const storage = editor.storage as unknown as { markdown: { getMarkdown(): string } };
  return storage.markdown.getMarkdown();
}

interface Parser {
  parse(text: string): string;
  md: { parse(text: string, env: object): Array<{ type: string; map: [number, number] | null }> };
}

function parserOf(editor: Editor) {
  return (editor.storage as unknown as { markdown: { parser: Parser } }).markdown.parser;
}

/** Use the same Markdown rules as the preview, including YAML, math and
 * fenced blocks. CodeMirror's visible syntax tree can be partial on long files. */
export function headingLines(editor: Editor, text: string): number[] {
  return parserOf(editor).md.parse(text, {})
    .filter(token => token.type === 'heading_open' && token.map)
    .map(token => token.map![0] + 1);
}

/** A new file starts with its own history, cursor and plugin state. */
export function markdownState(editor: Editor, markdown: string): EditorState {
  const doc = createDocument(parserOf(editor).parse(markdown), editor.schema);
  const state = EditorState.create({ doc, plugins: editor.state.plugins });
  // Let normalization plugins (notably trailingNode) settle before taking
  // the clean snapshot. A later focus or search must not dirty the file.
  return state.apply(state.tr.setMeta('addToHistory', false));
}

/** CJK-aware word and character count for the status bar. */
export function countText(editor: Editor): { words: number; chars: number } {
  const text = editor.state.doc.textBetween(0, editor.state.doc.content.size, '\n');
  return countWords(text);
}

export function countWords(text: string): { words: number; chars: number } {
  const chars = Array.from(text.replace(/\s/g, '')).length;
  const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu;
  const eastern = (text.match(cjk) ?? []).length;
  const other = text.replace(cjk, ' ').match(/[\p{L}\p{N}]+(?:['_’-][\p{L}\p{N}]+)*/gu);
  return { words: eastern + (other?.length ?? 0), chars };
}

/** Estimated reading time in minutes (about 400 words per minute). */
export function readingMinutes(words: number): number {
  return words ? Math.max(1, Math.round(words / 400)) : 0;
}

export interface Heading {
  level: number;
  text: string;
  pos: number;
}

/** All headings in document order — feeds the outline. */
export function getHeadings(editor: Editor): Heading[] {
  const headings: Heading[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name !== 'heading') return true;
    headings.push({
      level: Number(node.attrs.level) || 1,
      text: node.textContent.trim() || '（空标题）',
      pos,
    });
    return false;
  });
  return headings;
}
