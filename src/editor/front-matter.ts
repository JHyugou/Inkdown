import { Node } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';

/** Keep the YAML source, including indentation and comments, editable verbatim.
 * Without a separate block, Markdown treats the delimiter as a setext heading. */
export const FrontMatter = Node.create({
  name: 'frontMatter',
  group: 'block',
  content: 'text*',
  marks: '',
  code: true,
  defining: true,
  addAttributes() {
    return { end: { default: '---', parseHTML: element => element.dataset.end ?? '---' } };
  },
  parseHTML() { return [{ tag: 'pre[data-yaml]', priority: 100, preserveWhitespace: 'full' }]; },
  renderHTML({ node }) { return ['pre', { 'data-yaml': '', 'data-end': node.attrs.end }, ['code', 0]]; },
  addStorage() {
    return {
      markdown: {
        serialize(state: any, node: PMNode) {
          state.write('---\n');
          if (node.textContent) state.text(node.textContent + '\n', false);
          state.write(node.attrs.end);
          state.closeBlock(node);
        },
        parse: {
          setup(md: any) {
            if (md.__inkdownYaml) return;
            md.__inkdownYaml = true;
            md.block.ruler.before('hr', 'inkdownYaml', (state: any, start: number, end: number, silent: boolean) => {
              if (start !== 0 || state.parentType !== 'root' || !/^---[ \t]*\n/.test(state.src)) return false;
              for (let i = 1; i < end; i++) {
                const line = state.src.slice(state.bMarks[i], state.eMarks[i]).trimEnd();
                if (line !== '---' && line !== '...') continue;
                const text = state.src.slice(state.bMarks[1], state.bMarks[i] - 1);
                if (!/^[\w\p{L}.-]+\s*:/mu.test(text)) return false;
                if (silent) return true;
                const token = state.push('inkdownYaml', '', 0);
                token.content = text;
                token.markup = line;
                token.map = [0, i + 1];
                state.line = i + 1;
                return true;
              }
              return false;
            });
            md.renderer.rules.inkdownYaml = (tokens: any[], i: number) =>
              '<pre data-yaml data-end="' + tokens[i].markup + '"><code>' +
              md.utils.escapeHtml(tokens[i].content) + '</code></pre>';
          },
        },
      },
    };
  },
});
