import type { Editor } from '@tiptap/core';
import { h, icon } from '../dom';
import { flashBlocks } from '../motion';
import { getHeadings } from '../../editor/editor';
import type { Documents } from '../document';

/* ------------------------------------------------------------------ */
/* Document outline (table of contents) with scroll spy                */
/* ------------------------------------------------------------------ */

export interface Outline {
  el: HTMLElement;
  update(): void;
  track(): void;
  jump(index: number): void;
  reset(): void;
  setOpen(open: boolean): void;
  isOpen(): boolean;
}

export function createOutline(editor: Editor, scrollEl: HTMLElement, docs: Documents): Outline {
  const count = h('span', { class: 'outline-count' });
  const list = h('nav', { class: 'outline-list', id: 'outline-list', 'aria-label': '标题列表' });
  const filter = h('input', { type: 'text', placeholder: '筛选标题', 'aria-label': '筛选标题', class: 'outline-filter', hidden: true });
  const clear = () => { filter.value = ''; filter.hidden = true; applyFilter(); };
  const applyFilter = () => {
    const term = filter.value.toLowerCase().trim();
    items.forEach(item => { item.hidden = !item.getAttribute('aria-label')?.toLowerCase().includes(term); });
    const visible = items.filter(item => !item.hidden).length;
    count.textContent = term ? visible + ' / ' + items.length : String(items.length || '');
  };
  const toggle = h('button', { type: 'button', class: 'outline-search', 'data-tip': '筛选标题', 'aria-label': '筛选标题',
    onclick: () => { if (filter.hidden) { filter.hidden = false; filter.focus(); } else clear(); },
  }, icon('search'));
  filter.addEventListener('input', applyFilter);
  filter.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.stopPropagation(); clear(); docs.focus(); }
    if (event.key === 'Enter' && !event.isComposing) items.find(item => !item.hidden)?.click();
  });
  const el = h(
    'aside',
    { class: 'outline', id: 'outline', 'aria-label': '文档大纲' },
    h(
      'div',
      { class: 'outline-inner' },
      h(
        'div',
        { class: 'outline-head' },
        h('span', { class: 'outline-title' }, icon('list'), h('span', { textContent: '目录' })),
        count,
        toggle,
      ),
      filter,
      list,
    ),
  );

  let open = true;
  let signature: string | null = null;
  let items: HTMLButtonElement[] = [];
  let current = -1;
  const jump = (index: number) => {
    docs.renderPreview();
    const heading = getHeadings(editor)[index];
    if (!heading) return;
    if (docs.inSource) {
      const pos = docs.source.headingPositions()[index];
      if (pos !== undefined) docs.source.jump(pos);
    } else editor.chain().focus().setTextSelection(heading.pos + 1).run();
    const dom = editor.view.nodeDOM(heading.pos);
    if (dom instanceof HTMLElement && docs.mode !== 'source') {
      dom.scrollIntoView({ block: 'start' });
      flashBlocks(editor.view.dom as HTMLElement, [dom]);
    }
  };

  const empty = () =>
    h('p', {
      class: 'outline-empty',
      textContent: '还没有标题。输入 # 加空格创建标题后，这里会列出文档结构。',
    });

  const build = () => {
    const headings = getHeadings(editor);
    const next = headings.map((heading) => heading.level + ':' + heading.text + '@' + heading.pos).join('|');
    if (next === signature) return;
    const first = signature === null;
    signature = next;
    count.textContent = headings.length ? String(headings.length) : '';

    if (!headings.length) {
      items = [];
      list.replaceChildren(empty());
      current = -1;
      return;
    }

    items = headings.map((heading, index) => {
      const item = h(
        'button',
        {
          type: 'button',
          class: 'outline-item',
          'data-level': String(heading.level),
          style: { '--i': String(index) },
          'aria-label': heading.text,
        },
        h('span', { class: 'outline-num', textContent: String(index + 1).padStart(2, '0') }),
        h('span', { class: 'outline-text', textContent: heading.text }),
        h('span', { class: 'outline-leader', 'aria-hidden': 'true' }),
      );
      item.addEventListener('click', () => jump(index));
      return item;
    });
    list.replaceChildren(...items);
    applyFilter();
    current = -1;
    if (!first) list.classList.remove('is-entering');
    track();
  };

  const track = () => {
    if (!items.length) return;
    const nodes = editor.view.dom.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6');
    const line = scrollEl.getBoundingClientRect().top + 120;
    let active = -1;
    if (docs.mode === 'source') {
      const pos = docs.source.view.lineBlockAtHeight(docs.source.view.scrollDOM.scrollTop + 50).from;
      docs.source.headingPositions().forEach((start, index) => { if (start <= pos) active = index; });
    } else {
      for (let i = 0; i < nodes.length && nodes[i].getBoundingClientRect().top <= line; i++) active = i;
    }
    if (active === current) return;
    items[current]?.classList.remove('is-current');
    current = active;
    const item = items[current];
    if (item) {
      item.classList.add('is-current');
      if (item.hidden || !open) return;
      const box = list.getBoundingClientRect();
      const rect = item.getBoundingClientRect();
      if (rect.top < box.top || rect.bottom > box.bottom) {
        list.scrollTop += rect.top - box.top - box.height / 2 + rect.height / 2;
      }
    }
  };

  const setOpen = (value: boolean) => {
    open = value;
    el.classList.toggle('is-closed', !value);
    if (value) {
      list.classList.remove('is-entering');
      void list.offsetWidth;
      list.classList.add('is-entering');
    }
  };

  return {
    el,
    jump,
    reset: clear,
    update: build,
    track,
    setOpen,
    isOpen: () => open,
  };
}
