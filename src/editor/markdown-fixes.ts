import Bold from '@tiptap/extension-bold';
import HardBreak from '@tiptap/extension-hard-break';
import Italic from '@tiptap/extension-italic';
import Strike from '@tiptap/extension-strike';
import TaskList from '@tiptap/extension-task-list';
import { Table } from '@tiptap/extension-table';
import type { Node } from '@tiptap/pm/model';

/* ============================================================================
   Markdown round-trip fixes on top of tiptap-markdown

   Both overrides replace the library's default spec for the node of the same
   name (getMarkdownSpec merges extension.storage.markdown over the default).
   ============================================================================ */

/**
 * tiptap-markdown writes a hard break with state.write("\\\n"). Inside an
 * inline context that also flips the block-level "start of line" flag, so the
 * first line of the paragraph gets the block prefix a second time:
 *
 *   > a          > > a\
 *   > b    ->    > b
 *
 * Every save would nest the quote one level deeper. Appending directly and
 * clearing the flag keeps the round-trip stable.
 */
export const HardBreakMd = HardBreak.extend({
  addStorage() {
    return {
      markdown: {
        serialize(state: any, node: any, parent: any, index: number) {
          for (let i = index + 1; i < parent.childCount; i++) {
            if (parent.child(i).type === node.type) continue;
            if (state.inTable) {
              state.write('<br>');
              return;
            }
            state.append('\\\n');
            state.startOfLine = false;
            return;
          }
        },
      },
    };
  },
});

/**
 * Task lists carry no "tight" attribute, so tiptap-markdown renders them as
 * loose lists (a blank line between items). Render them tight like the
 * bullet lists they are.
 */
export const TaskListMd = TaskList.extend({
  addStorage() {
    return {
      markdown: {
        serialize(state: any, node: any) {
          // renderList() reads attrs, type and forEach from the node.
          const tight = {
            attrs: { tight: true },
            type: node.type,
            forEach: (fn: (child: unknown, offset: number, index: number) => void) => node.forEach(fn),
          };
          state.renderList(tight, '  ', () => '- ');
        },
      },
    };
  },
});

/* ---------- Marks ---------- */

/**
 * The default bold / italic / strike specs carry
 * expelEnclosingWhitespace. tiptap-markdown implements that by recording
 * mark positions from the output buffer, which is stale while an inline
 * run is being collected, so the opening delimiter is eaten inside
 * headings and table cells ("# **x**" -> "# x**"). Plain delimiters
 * round-trip correctly in every context.
 */
export const BoldMd = Bold.extend({
  addStorage() {
    return { markdown: { serialize: { open: '**', close: '**', mixable: true } } };
  },
});

export const ItalicMd = Italic.extend({
  addStorage() {
    return { markdown: { serialize: { open: '*', close: '*', mixable: true } } };
  },
});

export const StrikeMd = Strike.extend({
  addStorage() {
    return { markdown: { serialize: { open: '~~', close: '~~', mixable: true } } };
  },
});

// tiptap-markdown otherwise writes the literal string "[table]" for cells
// with several paragraphs, or after the user turns off the header row.
export const TableMd = Table.extend({
  addStorage() {
    return {
      markdown: {
        serialize(state: any, table: Node) {
          state.inTable = true;
          const width = table.firstChild?.childCount ?? 0;
          const divider = () => {
            const columns = Array.from({ length: width }, (_, col) => {
              const align = table.firstChild?.child(col).attrs.align;
              return align === 'center' ? ':---:' : align === 'right' ? '---:' : align === 'left' ? ':---' : '---';
            });
            state.write('| ' + columns.join(' | ') + ' |\n');
          };
          if (table.firstChild?.firstChild?.type.name !== 'tableHeader') {
            state.write('|' + '   |'.repeat(width) + '\n');
            divider();
          }
          table.forEach((row, _, i) => {
            state.write('| ');
            row.forEach((cell, _, j) => {
              if (j) state.write(' | ');
              const start = state.out.length;
              let first = true;
              cell.descendants((node) => {
                if (!node.inlineContent && !node.isLeaf) return true;
                if (!first) state.write('<br>');
                first = false;
                if (node.inlineContent) state.renderInline(node, false);
                else if (node.type.name === 'image') state.render(node, cell, 0);
                else state.text(node.attrs.latex ?? node.attrs.source ?? '');
                return false;
              });
              const text = state.out.slice(start).replace(/\|/g, '\\|').replace(/\n/g, '<br>');
              state.out = state.out.slice(0, start) + text;
            });
            state.write(' |\n');
            if (!i && row.firstChild?.type.name === 'tableHeader') divider();
          });
          state.inTable = false;
          state.closeBlock(table);
        },
        parse: {
          setup(md: any) {
            if (md.__inkdownBr) return;
            md.__inkdownBr = true;
            // Accept a line break token without enabling arbitrary raw HTML.
            md.inline.ruler.before('html_inline', 'inkdownBreak', (state: any, silent: boolean) => {
              if (state.src[state.pos] !== '<') return false;
              const br = /^<br\s*\/?>/i.exec(state.src.slice(state.pos));
              if (!br) return false;
              if (!silent) state.push('hardbreak', 'br', 0);
              state.pos += br[0].length;
              return true;
            });
          },
        },
      },
    };
  },
});
