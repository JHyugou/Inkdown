import type { Editor } from '@tiptap/core';
import { nextFrame } from './app/dom';
import { pickSavePath, printToPdf, stripExtension, writeTextFile, type PdfOptions } from './app/platform';
import { currentTheme, type Family } from './app/theme';
import { headingIds } from './app/media';
import { getHeadings } from './editor/editor';

/* ==================================================================
   Export
   ================================================================== */

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Serialise the live editor DOM, keeping what node views rendered:
 * Mermaid SVGs, KaTeX markup, task checkboxes. Editor-only scaffolding
 * (resize handles, selection classes, contenteditable) is stripped.
 */
function renderBody(editor: Editor): string {
  const live = editor.view.dom;
  const clone = live.cloneNode(true) as HTMLElement;
  const ids = headingIds(getHeadings(editor).map(item => item.text));
  clone.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach((node, i) => node.id = ids[i]);
  clone.querySelectorAll('.find-hit, .code-panel').forEach(node => node.replaceWith(...node.childNodes));
  clone.querySelectorAll('.code-tools').forEach(node => node.remove());
  clone.querySelectorAll('pre[data-yaml]').forEach(node => node.remove());
  clone.querySelectorAll('[data-local-image]').forEach(node => {
    if (!node.hasAttribute('src')) node.setAttribute('src', node.getAttribute('data-local-image')!);
    node.removeAttribute('data-local-image');
  });

  const liveDiagrams = live.querySelectorAll('.mermaid-node');
  clone.querySelectorAll('.mermaid-node').forEach((node, index) => {
    const source = liveDiagrams[index];
    const svg = source?.querySelector('.mermaid-diagram svg');
    const figure = document.createElement('figure');
    figure.className = 'mermaid-figure';
    if (svg) {
      figure.append(svg.cloneNode(true));
    } else {
      const pre = document.createElement('pre');
      const code = document.createElement('code');
      code.textContent = source?.querySelector<HTMLTextAreaElement>('.mermaid-source')?.value ?? '';
      pre.append(code);
      figure.append(pre);
    }
    node.replaceWith(figure);
  });

  clone.querySelectorAll('.tiptap-mathematics-render').forEach((node) => {
    const block = node.getAttribute('data-type') === 'block-math';
    const wrapper = document.createElement(block ? 'div' : 'span');
    wrapper.className = block ? 'math math-block' : 'math math-inline';
    wrapper.innerHTML = node.innerHTML;
    node.replaceWith(wrapper);
  });

  clone.querySelectorAll('input[type="checkbox"]').forEach((input) => {
    const box = document.createElement('span');
    box.className = (input as HTMLInputElement).checked ? 'check is-on' : 'check';
    input.replaceWith(box);
  });
  clone.querySelectorAll('label').forEach((label) => {
    // Drop the screen-reader-only text TipTap puts next to the checkbox.
    label.querySelectorAll('span[style]').forEach((span) => span.remove());
    label.replaceWith(...label.childNodes);
  });
  clone.querySelectorAll('.tableWrapper').forEach((wrap) => wrap.replaceWith(...wrap.childNodes));
  clone
    .querySelectorAll('.column-resize-handle, .ProseMirror-gapcursor, .ProseMirror-trailingBreak')
    .forEach((node) => node.remove());
  clone.querySelectorAll('.selectedCell').forEach((cell) => cell.classList.remove('selectedCell'));
  clone.querySelectorAll('.ProseMirror-selectednode').forEach(node => node.classList.remove('ProseMirror-selectednode'));
  clone.querySelectorAll('[contenteditable]').forEach((node) => node.removeAttribute('contenteditable'));
  clone.removeAttribute('class');
  clone.removeAttribute('aria-label');
  clone.removeAttribute('spellcheck');

  return '<article class="markdown-body">\n' + clone.innerHTML + '\n</article>';
}

const FAMILY_CSS: Record<Family, string> = {
  flat: ':root{--ink:#1c2233;--muted:#55607a;--line:#e2e7f3;--accent:#3d5cf5;--soft:#eef1f8;--code:#c2255c;--pre:#1b2036;--pre-ink:#e4e8f7;--radius:12px;--font:"Inter","Segoe UI","PingFang SC","Microsoft YaHei",system-ui,sans-serif}',
  news: ':root{--ink:#1b1a17;--muted:#57514a;--line:#cfc6b3;--accent:#a3241b;--soft:#ebe5d6;--code:#8a2f1f;--pre:#f0eadc;--pre-ink:#1b1a17;--radius:0px;--font:Georgia,"Times New Roman","Noto Serif SC","Songti SC","SimSun",serif}',
  swiss: ':root{--ink:#0a0a0a;--muted:#4a4a4a;--line:#d9d9d9;--accent:#e4002b;--soft:#f3f3f3;--code:#0a0a0a;--pre:#f3f3f3;--pre-ink:#0a0a0a;--radius:0px;--font:"Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei",sans-serif}',
};

const EXPORT_CSS = `
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{background:#fff;color:var(--ink);font-family:var(--font);font-size:16px;line-height:1.78;-webkit-font-smoothing:antialiased}
.markdown-body{max-width:820px;margin:0 auto;padding:56px 32px 96px}
.markdown-body>:first-child{margin-top:0}
h1,h2,h3,h4,h5,h6{line-height:1.22;margin:1.6em 0 .6em;font-weight:700}
h1{font-size:2.3em;letter-spacing:-.02em}
h2{font-size:1.6em;padding-top:.45em;border-top:2px solid var(--ink)}
h3{font-size:1.25em}
p,ul,ol,blockquote,table,pre,figure{margin:0 0 1em}
ul,ol{padding-left:1.6em}
li+li{margin-top:.2em}
a{color:var(--accent);text-decoration:underline;text-underline-offset:3px}
blockquote{margin:1.2em 0;padding:.2em 0 .2em 1.1em;border-left:4px solid var(--accent);color:var(--muted)}
code{padding:.15em .4em;font-size:.88em;background:var(--soft);color:var(--code);border-radius:var(--radius);font-family:"Cascadia Code",Consolas,monospace}
pre{padding:16px 18px;overflow:auto;background:var(--pre);color:var(--pre-ink);border-radius:var(--radius)}
pre code{padding:0;background:none;color:inherit}
table{border-collapse:collapse;width:100%;border-top:2px solid var(--ink);border-bottom:2px solid var(--ink)}
th,td{padding:8px 12px;text-align:left;border-bottom:1px solid var(--line);vertical-align:top}
th{font-weight:700;border-bottom:1px solid var(--ink)}
img{max-width:100%;height:auto;border-radius:var(--radius)}
hr{border:0;border-top:2px solid var(--ink);margin:2em 0}
figure{margin:1.4em 0;text-align:center}
.mermaid-figure svg{max-width:100%;height:auto}
ul[data-type="taskList"]{list-style:none;padding-left:.2em}
li[data-type="taskItem"]{margin-top:.3em;display:flex;align-items:baseline}
li[data-type="taskItem"]>div>p{margin:0}
.check{display:inline-block;width:.95em;height:.95em;margin-right:.5em;border:1.5px solid var(--ink);border-radius:calc(var(--radius)/3);vertical-align:-.1em;position:relative}
.check.is-on{background:var(--accent);border-color:var(--accent)}
.check.is-on::after{content:"";position:absolute;left:32%;top:12%;width:28%;height:52%;border:solid #fff;border-width:0 2px 2px 0;transform:rotate(45deg)}
.math-block{overflow-x:auto;text-align:center;margin:1em 0}
.hljs-comment,.hljs-quote{color:#8a8a8a;font-style:italic}
.hljs-keyword,.hljs-selector-tag,.hljs-doctag{color:var(--accent);font-weight:600}
.hljs-string,.hljs-regexp,.hljs-addition{color:var(--code)}
.hljs-number,.hljs-literal{color:var(--muted)}
.hljs-title,.hljs-section{font-weight:600}
@media print{
  body{background:#fff}
  .markdown-body{max-width:none;padding:0}
  pre,blockquote,figure,table{break-inside:avoid}
  h1,h2,h3{break-after:avoid}
}
`;

export function buildHtml(editor: Editor, title: string, family: Family, mathStyles = '.katex-html{display:none}'): string {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(title)}</title>
<style>
${mathStyles}
${FAMILY_CSS[family]}
${EXPORT_CSS}
</style>
</head>
<body>
${renderBody(editor)}
</body>
</html>`;
}

/** Export the document as a standalone HTML file. False when cancelled. */
export async function exportHtmlFile(editor: Editor, docName: string): Promise<boolean> {
  const title = stripExtension(docName);
  const path = await pickSavePath('html', title + '.html');
  if (!path) return false;
  const styles = editor.view.dom.querySelector('.katex')
    ? (await import('./editor/katex-export')).offlineMathStyles()
    : '';
  await writeTextFile(path, buildHtml(editor, title, currentTheme().family, styles), 'text/html;charset=utf-8');
  return true;
}

/**
 * Export the document as PDF. The window is switched to a print layout
 * (chrome hidden, light scheme) for the duration of the render.
 */
export async function exportPdfFile(docName: string, options: PdfOptions): Promise<boolean> {
  const path = await pickSavePath('pdf', stripExtension(docName) + '.pdf');
  if (!path) return false;

  const root = document.documentElement;
  const scheme = root.dataset.scheme;
  root.dataset.scheme = 'light';
  root.dataset.export = 'pdf';
  try {
    await nextFrame();
    await nextFrame();
    await printToPdf(path, options);
  } finally {
    delete root.dataset.export;
    root.dataset.scheme = scheme;
  }
  return true;
}
