import type { Editor } from '@tiptap/core';
import Image from '@tiptap/extension-image';
import { getHeadings } from '../editor/editor';
import type { Documents } from './document';
import { baseName, isTauri, pickFiles, readImage, watchFileDrop } from './platform';
import { reportError } from './commands';
import { h } from './dom';
import { isModalOpen } from './ui/dialogs';
import { toast } from './ui/toast';

const imageFile = /\.(png|jpe?g|bmp|gif|webp|avif|svg)$/i;
const textFile = /\.(md|mdown|markdown|mkd|txt)$/i;
const pending = new Map<HTMLImageElement, Promise<void>>();
const resolved = new WeakMap<HTMLImageElement, string>();

// Resolve only the view's src. The stored Markdown always retains its relative path.
export const DocumentImage = Image.extend({
  addStorage() {
    return {
      markdown: {
        serialize(state: any, node: any) {
          const src = node.attrs.src.replace(/([()])/g, '\\$1').replace(/ /g, '%20');
          const title = node.attrs.title ? ' "' + node.attrs.title.replace(/"/g, '\\"') + '"' : '';
          state.write('![' + state.esc(node.attrs.alt || '') + '](' + src + title + ')');
          if (!state.inTable) state.closeBlock(node);
        },
        parse: {
          setup(md: any) {
            if (md.__inkdownImage) return;
            md.__inkdownImage = true;
            const validate = md.validateLink;
            md.validateLink = (url: string) => validate(url) || /^data:image\/(?:svg\+xml|bmp|avif);base64,/i.test(url);
          },
        },
      },
    };
  },
  addNodeView() {
    return ({ node }) => {
      const dom = h('img', { alt: node.attrs.alt || '', title: node.attrs.title, referrerpolicy: 'no-referrer' });
      const src = String(node.attrs.src ?? '');
      if (/^(?:https?:\/\/|data:image\/|\/\/)/i.test(src) || !isTauri()) dom.src = src;
      else dom.dataset.localImage = src;
      return { dom, ignoreMutation: () => true, destroy: () => { pending.delete(dom); } };
    };
  },
});

export function resolveImages(editor: Editor, path: string | null) {
  editor.view.dom.querySelectorAll<HTMLImageElement>('img[data-local-image]').forEach(img => {
    const src = img.dataset.localImage!;
    if (!path) {
      resolved.delete(img);
      pending.delete(img);
      img.removeAttribute('src');
      img.alt ||= src;
      return;
    }
    if (resolved.get(img) === path) return;
    resolved.set(img, path);
    img.removeAttribute('src');
    delete img.dataset.tip;
    const load = async () => {
      try {
        const data = await readImage(decodeURIComponent(src.split(/[?#]/)[0]), path);
        if (resolved.get(img) === path) {
          img.src = data;
          await img.decode();
        }
      } catch {
        if (resolved.get(img) === path) {
          img.removeAttribute('src');
          img.alt ||= src;
          img.dataset.tip = '无法读取图片 · ' + src;
        }
      } finally {
        if (resolved.get(img) === path) pending.delete(img);
      }
    };
    pending.set(img, load());
  });
}

export async function waitForImages() { await Promise.all([...pending.values()]); }

function dataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('读取图片失败'));
    reader.readAsDataURL(file);
  });
}

export function headingIds(titles: string[]) {
  const seen = new Set<string>();
  return titles.map(text => {
    const base = text.toLowerCase().trim().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s+/g, '-') || 'section';
    let id = base;
    for (let i = 1; seen.has(id); i++) id = base + '-' + i;
    seen.add(id);
    return id;
  });
}

export function initMedia(editor: Editor, docs: Documents, jump: (index: number) => void) {
  const insert = async (files: (File | string)[]) => {
    const tab = docs.active;
    try {
      const images = await Promise.all(files.map(async file => ({
        src: typeof file === 'string' ? await readImage(file) : await dataUrl(file),
        alt: (typeof file === 'string' ? baseName(file) : file.name).replace(imageFile, ''),
      })));
      if (docs.active !== tab || !images.length) return;
      if (docs.inSource) {
        docs.source.insert(images.map(img => '![' + img.alt.replace(/[[\]]/g, '') + '](' + img.src + ')').join('\n\n'));
      } else {
        editor.chain().focus().insertContent(images.map(attrs => ({ type: 'image', attrs }))).run();
      }
    } catch (error) { reportError('插入图片失败', error); }
  };

  const hover = (show: boolean) => document.body.classList.toggle('file-hover', show && !isModalOpen());
  const drop = async (files: (File | string)[]) => {
    if (isModalOpen()) return;
    const name = (file: File | string) => typeof file === 'string' ? file : file.name;
    const documents = files.filter(file => textFile.test(name(file)));
    const images = files.filter(file => imageFile.test(name(file)));
    if (documents.length) await docs.open(documents);
    else if (images.length) await insert(images);
    else toast('请拖入 Markdown、文本或图片文件');
  };

  void watchFileDrop(paths => void drop(paths), hover).catch(error => reportError('无法监听文件拖放', error));
  window.addEventListener('paste', event => {
    if (!(event.target instanceof Element) || !event.target.closest('.tiptap-content, .cm-content') ||
        event.target.closest('input, textarea') || isModalOpen()) return;
    const files = Array.from(event.clipboardData?.files ?? []).filter(f => f.type.startsWith('image/'));
    if (!files.length) return;
    event.preventDefault();
    event.stopPropagation();
    void insert(files);
  }, true);
  window.addEventListener('dragover', event => {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    hover(true);
  }, true);
  window.addEventListener('dragleave', event => { if (!event.relatedTarget) hover(false); });
  window.addEventListener('drop', event => {
    hover(false);
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (!files.length) return;
    event.preventDefault();
    event.stopPropagation();
    void drop(files);
  }, true);

  async function visit(href: string) {
    if (href.startsWith('#')) {
      const id = decodeURIComponent(href.slice(1)).toLowerCase();
      const headings = getHeadings(editor).map(item => item.text);
      const index = headingIds(headings).indexOf(id);
      if (index >= 0) jump(index);
      else toast('没有找到对应标题');
    } else if (/^(https?:\/\/|mailto:|tel:)/i.test(href)) {
      if (isTauri()) {
        const { openUrl } = await import('@tauri-apps/plugin-opener');
        await openUrl(href);
      } else window.open(href, '_blank', 'noopener,noreferrer');
    } else toast('此链接无法直接打开');
  }
  editor.view.dom.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return;
    const link = event.target.closest('a');
    if (!link) return;
    event.preventDefault();
    if (event.ctrlKey || event.metaKey || docs.inSource) {
      void visit(link.getAttribute('href') ?? '').catch(error => reportError('无法打开链接', error));
    } else toast('按住 Ctrl 单击打开链接，按 Ctrl+K 编辑', { duration: 1800 });
  }, true);
  return async () => insert(await pickFiles('image/png,image/jpeg,image/gif,image/webp,image/avif,image/bmp,image/svg+xml', true));
}
