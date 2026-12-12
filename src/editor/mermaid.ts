import { Node, mergeAttributes } from '@tiptap/core';
import { h, icon } from '../app/dom';
import { enter } from '../app/motion';

/* ============================================================================
   Mermaid diagram block

   The source lives in the node's source attribute. The node view shows the
   rendered SVG; clicking the diagram (or the pencil button) opens an
   auto-growing source editor. Colours follow the active app theme.

   Markdown round-trip:
     serialize  ->  fenced mermaid block
     parse      ->  markdown-it renders <pre><code class="language-mermaid">,
                    which updateDOM() turns into <div data-type="mermaid">
   ============================================================================ */

export const MERMAID_TEMPLATE = 'graph TD;\n  A[开始] --> B[结束];';

let renderId = 0;

/** Map the app's design tokens onto Mermaid's theme variables. */
function themeVariables(): Record<string, string> {
  const style = getComputedStyle(document.documentElement);
  const v = (name: string) => style.getPropertyValue(name).trim();
  return {
    background: v('--paper'),
    fontFamily: v('--font-editor'),
    fontSize: '14px',
    primaryColor: v('--accent-soft'),
    primaryTextColor: v('--text'),
    primaryBorderColor: v('--accent'),
    secondaryColor: v('--surface-2'),
    secondaryTextColor: v('--text'),
    secondaryBorderColor: v('--border-strong'),
    tertiaryColor: v('--surface-3'),
    tertiaryTextColor: v('--text-2'),
    tertiaryBorderColor: v('--border'),
    lineColor: v('--text-2'),
    textColor: v('--text'),
    mainBkg: v('--accent-soft'),
    nodeBorder: v('--accent'),
    nodeTextColor: v('--text'),
    clusterBkg: v('--surface-2'),
    clusterBorder: v('--border-strong'),
    titleColor: v('--text'),
    edgeLabelBackground: v('--paper'),
    noteBkgColor: v('--surface-2'),
    noteTextColor: v('--text'),
    noteBorderColor: v('--border-strong'),
    actorBkg: v('--accent-soft'),
    actorBorder: v('--accent'),
    actorTextColor: v('--text'),
    actorLineColor: v('--text-2'),
    signalColor: v('--text'),
    signalTextColor: v('--text'),
    labelBoxBkgColor: v('--surface-2'),
    labelBoxBorderColor: v('--border-strong'),
    labelTextColor: v('--text'),
    loopTextColor: v('--text'),
    sequenceNumberColor: v('--accent-fg'),
    pieTitleTextColor: v('--text'),
    pieSectionTextColor: v('--accent-fg'),
    pieLegendTextColor: v('--text'),
    pieStrokeColor: v('--paper'),
  };
}

export const Mermaid = Node.create({
  name: 'mermaid',

  group: 'block',

  atom: true,

  addAttributes() {
    return {
      source: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-source') ?? '',
        renderHTML: (attributes) => ({ 'data-source': attributes.source }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="mermaid"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'mermaid' })];
  },

  addNodeView() {
    return ({ node, editor, getPos }: any) => {
      let current = node;
      let editing = false;
      let renderToken = 0;
      let debounce = 0;

      const diagram = h('div', { class: 'mermaid-diagram' });
      const canvas = h('div', { class: 'mermaid-canvas' });
      diagram.append(canvas);
      const status = h('span', { class: 'mermaid-status' });
      const source = h('textarea', {
        class: 'mermaid-source',
        spellcheck: false,
        'aria-label': 'Mermaid 源码',
      });
      source.value = node.attrs.source || '';

      const editBtn = h(
        'button',
        { type: 'button', class: 'mermaid-btn', 'data-tip': '编辑源码', 'aria-label': '编辑源码' },
        icon('edit'),
      );
      const deleteBtn = h(
        'button',
        { type: 'button', class: 'mermaid-btn is-danger', 'data-tip': '删除图表', 'aria-label': '删除图表' },
        icon('trash'),
      );

      const container = h(
        'div',
        { class: 'mermaid-node' },
        h(
          'div',
          { class: 'mermaid-head' },
          icon('mermaid'),
          h('span', { class: 'mermaid-title', textContent: 'Mermaid' }),
          status,
          h('div', { class: 'mermaid-actions' }, editBtn, deleteBtn),
        ),
        h('div', { class: 'mermaid-body' }, diagram, h('div', { class: 'mermaid-source-wrap' }, source)),
      );

      const setStatus = (text: string, kind: 'idle' | 'loading' | 'error' = 'idle') => {
        status.textContent = text;
        status.dataset.kind = kind;
      };

      const grow = () => {
        source.style.height = 'auto';
        source.style.height = Math.max(132, source.scrollHeight) + 'px';
      };

      const setEditing = (value: boolean) => {
        if (value && !editor.isEditable) return;
        editing = value;
        container.classList.toggle('is-editing', value);
        editBtn.replaceChildren(icon(value ? 'check' : 'edit'));
        const tip = value ? '完成' : '编辑源码';
        editBtn.dataset.tip = tip;
        editBtn.setAttribute('aria-label', tip);
        if (value) {
          grow();
          source.focus();
          source.setSelectionRange(source.value.length, source.value.length);
        } else {
          source.blur();
        }
      };

      const render = async () => {
        const code = source.value.trim();
        const token = ++renderToken;
        if (!code) {
          canvas.replaceChildren(
            h('div', { class: 'mermaid-state', textContent: '空图表 — 点击「编辑源码」输入 Mermaid 代码' }),
          );
          setStatus('');
          return;
        }
        setStatus('渲染中…', 'loading');
        try {
          const { default: mermaid } = await import('mermaid');
          if (token !== renderToken) return;
          mermaid.initialize({
            startOnLoad: false,
            securityLevel: 'strict',
            theme: 'base',
            themeVariables: themeVariables(),
          });
          const { svg } = await mermaid.render('mermaid-svg-' + ++renderId, code);
          if (token !== renderToken) return;
          canvas.innerHTML = svg;
          setStatus('');
          if (canvas.firstElementChild) void enter(canvas.firstElementChild, 'fade', 280);
        } catch (error) {
          if (token !== renderToken) return;
          const message = error instanceof Error ? error.message : String(error);
          canvas.replaceChildren(
            h('div', { class: 'mermaid-error', textContent: '图表语法错误：' + message }),
          );
          setStatus('语法错误', 'error');
        }
      };

      const schedule = () => {
        window.clearTimeout(debounce);
        grow();
        // Persist every edit immediately. Only rendering may be delayed.
        const pos = getPos();
        if (typeof pos === 'number' && editor.isEditable && current.attrs.source !== source.value) {
          editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, 'source', source.value));
        }
        renderToken++;
        setStatus('渲染中…', 'loading');
        debounce = window.setTimeout(() => void render(), 320);
      };

      // Keep ProseMirror from intercepting typing inside the source editor.
      for (const type of ['keydown', 'keyup', 'mousedown', 'click']) {
        source.addEventListener(type, (event) => event.stopPropagation());
      }
      source.addEventListener('input', schedule);
      source.addEventListener('keydown', event => {
        if (event.key === 'Escape' && !event.isComposing) setEditing(false);
      });

      for (const button of [editBtn, deleteBtn]) {
        button.addEventListener('mousedown', (event) => event.stopPropagation());
        button.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
        });
      }
      editBtn.addEventListener('click', () => setEditing(!editing));
      deleteBtn.addEventListener('click', () => {
        if (!editor.isEditable) return;
        const pos = typeof getPos === 'function' ? getPos() : undefined;
        if (typeof pos === 'number') {
          editor.view.dispatch(editor.state.tr.delete(pos, pos + current.nodeSize));
        }
      });

      // Clicking the rendered diagram opens the source editor. mousedown is
      // NOT stopped so ProseMirror can still select the node (Backspace then
      // deletes the diagram when it is not being edited).
      diagram.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!editing) setEditing(true);
      });

      const onTheme = () => {
        if (!editing) void render();
      };
      document.addEventListener('mdreader:theme', onTheme);

      void render();

      return {
        dom: container,
        update: (updated: any) => {
          if (updated.type !== current.type) return false;
          current = updated;
          if ((updated.attrs.source || '') !== source.value) {
            window.clearTimeout(debounce);
            source.value = updated.attrs.source || '';
            void render();
          }
          return true;
        },
        // ProseMirror passes the DOM event itself (not a wrapper object).
        stopEvent: (event: Event) => {
          const target = event.target;
          return (
            target === source ||
            (target instanceof HTMLElement && (editBtn.contains(target) || deleteBtn.contains(target)))
          );
        },
        selectNode: () => container.classList.add('is-selected'),
        deselectNode: () => container.classList.remove('is-selected'),
        destroy: () => {
          renderToken++;
          window.clearTimeout(debounce);
          document.removeEventListener('mdreader:theme', onTheme);
        },
      };
    };
  },

  addStorage() {
    return {
      markdown: {
        serialize(state: any, node: any) {
          state.write('\`\`\`mermaid\n');
          state.text(node.attrs.source || '', false);
          state.ensureNewLine();
          state.write('\`\`\`');
          state.closeBlock(node);
        },
        parse: {
          updateDOM(element: HTMLElement) {
            // markdown-it renders mermaid fences as
            // <pre><code class="language-mermaid">…</code></pre>; turn those
            // into the div shape this node's parseHTML expects.
            element.querySelectorAll('pre > code.language-mermaid').forEach((code) => {
              const pre = code.parentElement;
              if (!pre) return;
              const div = document.createElement('div');
              div.setAttribute('data-type', 'mermaid');
              div.setAttribute('data-source', code.textContent || '');
              pre.replaceWith(div);
            });
          },
        },
      },
    };
  },
});
