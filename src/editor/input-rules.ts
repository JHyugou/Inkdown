import { Extension } from '@tiptap/core';
import { InputRule, inputRules, textblockTypeInputRule } from '@tiptap/pm/inputrules';
import type { MarkType } from '@tiptap/pm/model';
import { TextSelection, type EditorState } from '@tiptap/pm/state';

/**
 * Typora-style input rules. StarterKit already covers headings, blockquotes,
 * bullet / ordered lists, strike (~~) and the horizontal rule; this adds:
 *
 *   three backticks        -> code block
 *   three backticks + lang -> code block with a language
 *   [ ] or [x] + space     -> task list item
 *   **bold**  __bold__     -> bold
 *   *italic*  _italic_     -> italic
 *   `code`                 -> inline code
 */

/**
 * Wrap the text between two delimiters in a mark.
 *
 * prosemirror-inputrules calls the handler as
 *   (state, match, start, end, text) => Transaction | null
 * where `text` is the character just typed: it is part of the match but not
 * yet in the document, so the closing delimiter is only partly there.
 */
function markRule(pattern: RegExp, delimiter: number, type: MarkType): InputRule {
  return new InputRule(pattern, (state: EditorState, match: RegExpMatchArray, start: number, end: number) => {
    const inner = match[1];
    if (!inner) return null;
    // Characters the pattern kept in front of the opening delimiter as context.
    const lead = match[0].length - (delimiter * 2 + inner.length);
    const openEnd = start + lead + delimiter;
    const innerEnd = openEnd + inner.length;
    const closing = end - innerEnd;
    if (closing < 0 || closing > delimiter) return null;
    const tr = state.tr;
    tr.addMark(openEnd, innerEnd, type.create());
    tr.delete(innerEnd, end);
    tr.delete(start + lead, openEnd);
    // The caret now sits at the end of the marked text; typing on from here
    // must not continue in the mark.
    tr.removeStoredMark(type);
    return tr;
  });
}

export const MarkdownInputRules = Extension.create({
  name: 'markdownInputRules',

  addProseMirrorPlugins() {
    const { nodes, marks } = this.editor.schema;
    const rules: InputRule[] = [];

    if (nodes.codeBlock) {
      rules.push(
        textblockTypeInputRule(/^```$/, nodes.codeBlock, () => ({ language: null })),
        textblockTypeInputRule(
          /^```([a-zA-Z0-9_+#-]+)\s$/,
          nodes.codeBlock,
          (match) => ({ language: match[1] }),
        ),
      );
    }

    if (nodes.taskList && nodes.taskItem && nodes.paragraph) {
      rules.push(
        new InputRule(
          /^\s*\[([ xX])\]\s$/,
          (state: EditorState, match: RegExpMatchArray, start: number, end: number) => {
            const $from = state.doc.resolve(start);
            // Only an otherwise empty text block converts.
            if (start !== $from.start() || end !== $from.end()) return null;

            let from = $from.before($from.depth);
            let to = $from.after($from.depth);
            if ($from.depth === 2) {
              // "- [ ] " inside a single-item bullet list: replace the list.
              const list = $from.node(1);
              if (list.type !== nodes.bulletList || list.childCount !== 1) return null;
              from = $from.before(1);
              to = $from.after(1);
            } else if ($from.depth !== 1) {
              return null;
            }

            const item = nodes.taskItem.create(
              { checked: match[1].toLowerCase() === 'x' },
              nodes.paragraph.create(),
            );
            const tr = state.tr.replaceWith(from, to, nodes.taskList.create(null, item));
            // Put the caret inside the new task item's paragraph
            // (taskList > taskItem > paragraph).
            return tr.setSelection(TextSelection.create(tr.doc, from + 3));
          },
        ),
      );
    }

    // Bold before italic, so **text** is not read as *text*.
    if (marks.bold) {
      rules.push(markRule(/(?:\*\*)([^*]+)(?:\*\*)$/, 2, marks.bold));
      rules.push(markRule(/(?:__)([^_]+)(?:__)$/, 2, marks.bold));
    }
    if (marks.italic) {
      rules.push(markRule(/(?:^|[^*])\*([^*]+)\*$/, 1, marks.italic));
      rules.push(markRule(/(?:^|[^_])_([^_]+)_$/, 1, marks.italic));
    }
    if (marks.code) {
      rules.push(markRule(/(?:^|[^`])`([^`]+)`$/, 1, marks.code));
    }

    return [inputRules({ rules })];
  },
});
