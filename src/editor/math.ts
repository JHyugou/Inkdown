import { InputRule } from '@tiptap/core';
import { InlineMath, BlockMath } from '@tiptap/extension-mathematics';
import 'katex/dist/katex.min.css';

/* ============================================================================
   KaTeX math for Inkdown

   @tiptap/extension-mathematics renders KaTeX and provides commands, but it
   does not talk to tiptap-markdown: that library only honours node rules
   registered through extension.storage.markdown. Without a bridge, math
   nodes would serialize to raw HTML and never be parsed back from Markdown.

   This module registers the serialize / parse specs for both math nodes and
   replaces the input rules with Typora-style syntax ($x$ inline, $$x$$ block).
   ============================================================================ */

function escapeAttr(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function latexFromAttrs(attrs: Array<[string, string]> | null | undefined): string {
  const pair = attrs?.find((a) => a[0] === 'data-latex');
  return pair ? pair[1] : '';
}

/* ---------- tiptap-markdown node specs ---------- */

const inlineMathMarkdownSpec = {
  serialize(state: any, node: any) {
    // append(), not write(): inside an inline context write() would flush
    // the previous block's closing newlines into this paragraph's text.
    state.append('$' + (node.attrs?.latex ?? '') + '$');
  },
  parse: {
    setup(md: any) {
      // MarkdownParser calls setup() on every parse — guard against duplicates.
      if (md.__mdReaderMathInline) return;
      md.__mdReaderMathInline = true;

      // Sticky regex: matched exactly at state.pos. markdown-it's text rule
      // treats the dollar sign as a terminator char ("reserved for extensions"),
      // so this rule always gets a chance at a dollar position.
      const re = /(?<!\$)\$([^$\n]+?)\$(?!\$)/y;
      md.inline.ruler.after('escape', 'mdReaderMathInline', (state: any, silent: boolean) => {
        re.lastIndex = state.pos;
        const match = re.exec(state.src);
        if (!match) return false;
        const latex = match[1];
        // Reject empty / space-adjacent latex so "$100 and $200" stays literal.
        if (!latex.trim() || /^\s|\s$/.test(latex)) return false;
        if (!silent) {
          const token = state.push('mdReaderMathInline', '', 0);
          token.attrs = [['data-latex', latex]];
          token.markup = match[0];
        }
        state.pos += match[0].length;
        return true;
      });

      md.renderer.rules.mdReaderMathInline = (tokens: any[], idx: number) =>
        '<span data-type="inline-math" data-latex="' +
        escapeAttr(latexFromAttrs(tokens[idx].attrs)) +
        '"></span>';
    },
  },
};

const blockMathMarkdownSpec = {
  serialize(state: any, node: any) {
    state.write('$$\n');
    state.text(node.attrs?.latex ?? '', false);
    state.ensureNewLine();
    state.write('$$');
    state.closeBlock(node);
  },
  parse: {
    setup(md: any) {
      if (md.__mdReaderBlockMath) return;
      md.__mdReaderBlockMath = true;

      md.block.ruler.before(
        'fence',
        'mdReaderBlockMath',
        (state: any, startLine: number, endLine: number, silent: boolean) => {
          const pos = state.bMarks[startLine] + state.tShift[startLine];
          const max = state.eMarks[startLine];
          if (state.src.charCodeAt(pos) !== 0x24) return false; // $
          if (state.src.charCodeAt(pos + 1) !== 0x24) return false; // $
          if (state.sCount[startLine] - state.blkIndent >= 4) return false; // indented code

          const rest = state.src.slice(pos + 2, max);

          // Same-line form: $$latex$$ — must be alone on the line, otherwise
          // trailing content would be silently dropped.
          const closeIdx = rest.indexOf('$$');
          if (closeIdx !== -1) {
            const latex = rest.slice(0, closeIdx).trim();
            const after = rest.slice(closeIdx + 2);
            if (!latex || after.trim() !== '') return false;
            if (!silent) {
              const token = state.push('mdReaderBlockMath', '', 0);
              token.attrs = [['data-latex', latex]];
              token.map = [startLine, startLine + 1];
              token.markup = '$$';
            }
            state.line = startLine + 1;
            return true;
          }

          // Multi-line form: opening $$, latex lines, closing $$
          let endFound = -1;
          for (let i = startLine + 1; i < endLine; i++) {
            const ls = state.bMarks[i] + state.tShift[i];
            const le = state.eMarks[i];
            if (state.src.slice(ls, le).trim() === '$$') {
              endFound = i;
              break;
            }
          }
          if (endFound === -1) return false;

          const parts: string[] = [];
          for (let i = startLine + 1; i < endFound; i++) {
            parts.push(
              state.src.slice(state.bMarks[i] + state.tShift[i], state.eMarks[i]),
            );
          }
          const latex = parts.join('\n').replace(/\n+$/, '');
          if (!latex.trim()) return false;

          if (!silent) {
            const token = state.push('mdReaderBlockMath', '', 0);
            token.attrs = [['data-latex', latex]];
            token.map = [startLine, endFound + 1];
            token.markup = '$$';
          }
          state.line = endFound + 1;
          return true;
        },
      );

      md.renderer.rules.mdReaderBlockMath = (tokens: any[], idx: number) =>
        '<div data-type="block-math" data-latex="' +
        escapeAttr(latexFromAttrs(tokens[idx].attrs)) +
        '"></div>\n';
    },
  },
};

/* ---------- Typora-style input rules ---------- */

const findInlineMath = (text: string) => {
  const re = /(?<!\$)\$([^$\n]+?)\$(?!\$)/g;
  let match = re.exec(text);
  while (match !== null) {
    const latex = match[1];
    if (latex.trim() && !/^\s|\s$/.test(latex)) {
      return { index: match.index, text: match[0], data: { latex } };
    }
    // A valid match can start inside a rejected one (at its trailing dollar).
    re.lastIndex = match.index + 1;
    match = re.exec(text);
  }
  return null;
};

const findBlockMath = (text: string) => {
  const re = /\$\$([^$]+?)\$\$/g;
  const match = re.exec(text);
  if (!match) return null;
  const latex = match[1].trim();
  if (!latex) return null;
  return { index: match.index, text: match[0], data: { latex } };
};

/* ---------- Extended nodes (katexOptions / onClick are configured where used) ---------- */

export const InlineMathMd = InlineMath.extend({
  addStorage() {
    return { markdown: inlineMathMarkdownSpec };
  },
  addInputRules() {
    return [
      new InputRule({
        find: findInlineMath,
        handler: ({ state, range, match }: any) => {
          const latex = match?.data?.latex;
          if (typeof latex !== 'string') return null;
          state.tr.replaceWith(range.from, range.to, this.type.create({ latex }));
        },
      }),
    ];
  },
});

export const BlockMathMd = BlockMath.extend({
  addStorage() {
    return { markdown: blockMathMarkdownSpec };
  },
  addInputRules() {
    return [
      new InputRule({
        find: findBlockMath,
        handler: ({ state, range, match }: any) => {
          const latex = match?.data?.latex;
          if (typeof latex !== 'string') return null;
          const { tr } = state;
          const $from = state.doc.resolve(range.from);
          // Only convert when the match occupies the whole (empty) text block,
          // so "$$x$$ trailing text" is not turned into a block node mid-line.
          const isStandalone =
            $from.depth > 0 &&
            $from.parent.isTextblock &&
            range.from === $from.start() &&
            range.to === $from.end();
          if (!isStandalone) return null;
          tr.replaceWith($from.before(), $from.after(), this.type.create({ latex }));
        },
      }),
    ];
  },
});
