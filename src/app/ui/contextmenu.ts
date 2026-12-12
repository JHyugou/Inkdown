import { buildMenu, openMenuAt, type MenuEntry } from './popover';

/**
 * Replace the WebView's native context menu everywhere in the window.
 * The caller decides which entries apply to the element under the pointer.
 */
export function initContextMenu(build: (target: HTMLElement, event: MouseEvent) => MenuEntry[]): void {
  window.addEventListener(
    'contextmenu',
    (event) => {
      const target = event.target instanceof HTMLElement ? event.target : document.body;
      if (target.closest('input, textarea, .cm-editor, .modal')) return;
      event.preventDefault();
      const entries = build(target, event);
      if (!entries.length) return;
      openMenuAt(event.clientX, event.clientY, buildMenu(entries));
    },
    true,
  );
}
