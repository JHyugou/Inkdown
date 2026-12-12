import katex from 'katex';
import { h } from '../app/dom';
import { promptDialog } from '../app/ui/dialogs';

/** LaTeX prompt with a live KaTeX preview. Resolves to null when cancelled. */
export function openMathDialog(opts: {
  title: string;
  initial: string;
  block: boolean;
}): Promise<string | null> {
  return promptDialog({
    title: opts.title,
    icon: 'math',
    label: 'LaTeX 公式',
    initial: opts.initial,
    multiline: true,
    rows: 4,
    placeholder: '\\int_{-\\infty}^{\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi}',
    hint: '支持 KaTeX 语法，下方为实时预览。Ctrl+Enter 确认。',
    confirmLabel: '确定',
    validate: (value) => (value.trim() ? null : '请输入公式'),
    preview: (value, target) => {
      const latex = value.trim();
      if (!latex) {
        target.replaceChildren(h('span', { class: 'math-preview-empty', textContent: '预览将显示在这里' }));
        return;
      }
      try {
        const html = katex.renderToString(latex, {
          displayMode: opts.block,
          throwOnError: true,
          output: 'html',
        });
        target.innerHTML = html;
        target.classList.remove('is-error');
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        target.classList.add('is-error');
        target.replaceChildren(
          h('span', { class: 'math-preview-error', textContent: '语法错误：' + message }),
        );
      }
    },
  }).then((result) => result?.value ?? null);
}
