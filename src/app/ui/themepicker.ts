import { h } from '../dom';
import type { Origin } from '../commands';
import { applyTheme, currentTheme, onThemeChange } from '../theme';
import { schemeSwitch, themeCards } from './controls';
import { openPopover } from './popover';

/** Quick theme picker: three family cards + light / dark switch. */
export function openThemePicker(opts: {
  anchor: HTMLElement;
  onMore(): void;
}): void {
  const cards = themeCards({
    onPick: (family, origin) =>
      applyTheme({ family, scheme: currentTheme().scheme }, origin),
  });
  const scheme = schemeSwitch({
    onChange: (value, origin) =>
      applyTheme({ family: currentTheme().family, scheme: value }, origin),
  });
  const more = h('button', {
    type: 'button',
    class: 'link-btn',
    textContent: '更多外观设置…',
  });
  const content = h(
    'div',
    { class: 'theme-pop' },
    h('div', { class: 'pop-title', textContent: '主题风格' }),
    cards.el,
    h('div', { class: 'pop-title', textContent: '明暗模式' }),
    h('div', { class: 'theme-scheme' }, scheme.el),
    more,
  );

  const stop = onThemeChange(() => {
    cards.sync();
    scheme.sync();
  });
  const pop = openPopover({
    anchor: opts.anchor,
    align: 'end',
    className: 'theme-popover',
    content,
    onClose: stop,
  });
  more.addEventListener('click', () => {
    pop.close();
    opts.onMore();
  });
}

export type { Origin };
