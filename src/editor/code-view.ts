import type { NodeViewRenderer } from '@tiptap/core';
import { h, icon } from '../app/dom';
import { toast } from '../app/ui/toast';
import { promptDialog } from '../app/ui/dialogs';

export const codeView: NodeViewRenderer = ({ node, getPos, editor }) => {
  let current = node;
  const code = h('code');
  const lang = h('button', {
    type: 'button', class: 'code-lang', 'aria-label': '代码语言', 'data-tip': '修改高亮语言',
  });
  const copy = h('button', {
    type: 'button', class: 'code-copy', 'aria-label': '复制代码', 'data-tip': '复制代码',
  }, icon('copy'), '复制');
  const tools = h('div', { class: 'code-tools', contenteditable: 'false' }, lang, copy);
  const dom = h('div', { class: 'code-panel' }, tools, h('pre', null, code));
  const sync = () => {
    lang.textContent = current.attrs.language || '纯文本';
    code.className = current.attrs.language ? 'language-' + current.attrs.language : '';
  };
  sync();
  tools.addEventListener('mousedown', event => event.preventDefault());
  lang.addEventListener('click', async () => {
    if (!editor.isEditable) return;
    const value = await promptDialog({
      title: '代码块语言', icon: 'codeBlock', label: '高亮语言',
      initial: current.attrs.language || '', placeholder: '例如 python、js、sql、rust',
      confirmLabel: '应用', hint: '留空恢复为纯文本。语言标记将保存在 Markdown 代码围栏中。',
      validate: s => /^[\w+#.-]*$/.test(s.trim()) ? null : '语言标记中不能包含空格或特殊符号',
    });
    const pos = getPos();
    if (value && typeof pos === 'number' && editor.state.doc.nodeAt(pos) === current) {
      editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, 'language', value.value.trim() || null));
    }
  });
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(current.textContent);
      toast('代码已复制', { kind: 'success', duration: 1500 });
    } catch { toast('无法访问剪贴板，请选中代码复制', { kind: 'error' }); }
  });
  return {
    dom, contentDOM: code,
    stopEvent: event => event.target instanceof Node && tools.contains(event.target),
    ignoreMutation: mutation => tools.contains(mutation.target),
    update(updated) {
      if (updated.type !== current.type) return false;
      current = updated;
      sync();
      return true;
    },
  };
};
