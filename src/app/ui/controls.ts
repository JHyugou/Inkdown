import { h, icon } from '../dom';
import type { IconName } from '../icons';
import { FAMILIES, currentTheme, type Family, type Scheme } from '../theme';

/* ------------------------------------------------------------------ */
/* Segmented control with a sliding thumb                              */
/* ------------------------------------------------------------------ */

export interface SegOption<T extends string> {
  value: T;
  label: string;
  icon?: IconName;
}

export interface Segmented<T extends string> {
  el: HTMLElement;
  get value(): T;
  set(value: T, silent?: boolean): void;
  place(): void;
}

export function segmented<T extends string>(opts: {
  options: ReadonlyArray<SegOption<T>>;
  value: T;
  onChange?: (value: T) => void;
  label?: string;
  size?: 'sm' | 'md';
}): Segmented<T> {
  let current = opts.value;
  const thumb = h('span', { class: 'seg-thumb', 'aria-hidden': 'true' });
  const buttons = opts.options.map((option) =>
    h(
      'button',
      {
        type: 'button',
        class: 'seg-opt',
        role: 'radio',
        'aria-checked': String(option.value === current),
        'data-value': option.value,
        tabIndex: option.value === current ? 0 : -1,
      },
      option.icon ? icon(option.icon) : null,
      h('span', { textContent: option.label }),
    ),
  );
  const el = h(
    'div',
    {
      class: 'seg' + (opts.size === 'sm' ? ' seg-sm' : ''),
      role: 'radiogroup',
      'aria-label': opts.label ?? '',
    },
    thumb,
    buttons,
  );

  const place = () => {
    const active = buttons[opts.options.findIndex((o) => o.value === current)];
    if (!active) return;
    thumb.style.setProperty('--sx', active.offsetLeft + 'px');
    thumb.style.setProperty('--sy', active.offsetTop + 'px');
    thumb.style.setProperty('--sw', active.offsetWidth + 'px');
    thumb.style.setProperty('--sh', active.offsetHeight + 'px');
  };

  const set = (value: T, silent = false) => {
    current = value;
    buttons.forEach((button, index) => {
      const on = opts.options[index].value === value;
      button.setAttribute('aria-checked', String(on));
      button.tabIndex = on ? 0 : -1;
    });
    place();
    if (!silent) opts.onChange?.(value);
  };

  buttons.forEach((button, index) => {
    button.addEventListener('click', () => set(opts.options[index].value));
  });
  el.addEventListener('keydown', (event) => {
    const dir = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1
      : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
    if (!dir) return;
    event.preventDefault();
    const index = opts.options.findIndex((o) => o.value === current);
    const next = (index + dir + opts.options.length) % opts.options.length;
    set(opts.options[next].value);
    buttons[next].focus();
  });

  new ResizeObserver(place).observe(el);
  requestAnimationFrame(place);

  return {
    el,
    get value() {
      return current;
    },
    set,
    place,
  };
}

/* ------------------------------------------------------------------ */
/* Switch                                                              */
/* ------------------------------------------------------------------ */

export interface SwitchControl {
  el: HTMLButtonElement;
  get checked(): boolean;
  set(checked: boolean): void;
}

export function switchControl(opts: {
  checked: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}): SwitchControl {
  let checked = opts.checked;
  const el = h('button', {
    type: 'button',
    class: 'switch',
    role: 'switch',
    'aria-checked': String(checked),
    'aria-label': opts.label,
  });
  const set = (value: boolean) => {
    checked = value;
    el.setAttribute('aria-checked', String(value));
  };
  el.addEventListener('click', () => {
    set(!checked);
    opts.onChange(checked);
  });
  return {
    el,
    get checked() {
      return checked;
    },
    set,
  };
}

/* ------------------------------------------------------------------ */
/* Stepper                                                             */
/* ------------------------------------------------------------------ */

export interface Stepper {
  el: HTMLElement;
  get value(): number;
  set(value: number): void;
}

export function stepper(opts: {
  value: number;
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
  label: string;
  onChange: (value: number) => void;
}): Stepper {
  let value = opts.value;
  const output = h('output', { class: 'step-val', textContent: opts.format(value) });
  const minus = h('button', { type: 'button', class: 'step-btn', 'aria-label': opts.label + '：减小' }, icon('minus'));
  const plus = h('button', { type: 'button', class: 'step-btn', 'aria-label': opts.label + '：增大' }, icon('plus'));
  const el = h('div', { class: 'stepper', role: 'group', 'aria-label': opts.label }, minus, output, plus);
  const set = (next: number) => {
    value = Math.min(opts.max, Math.max(opts.min, next));
    output.textContent = opts.format(value);
    minus.disabled = value <= opts.min;
    plus.disabled = value >= opts.max;
  };
  minus.addEventListener('click', () => {
    set(value - opts.step);
    opts.onChange(value);
  });
  plus.addEventListener('click', () => {
    set(value + opts.step);
    opts.onChange(value);
  });
  set(value);
  return {
    el,
    get value() {
      return value;
    },
    set,
  };
}

/* ------------------------------------------------------------------ */
/* Theme cards                                                         */
/* ------------------------------------------------------------------ */

export interface ThemeCards {
  el: HTMLElement;
  sync(): void;
}

/** Three family cards, each with a miniature layout preview. */
export function themeCards(opts: {
  onPick: (family: Family, origin: { x: number; y: number }) => void;
}): ThemeCards {
  const cards = FAMILIES.map((family) =>
    h(
      'button',
      {
        type: 'button',
        class: 'theme-card',
        'data-family': family.id,
        'aria-pressed': 'false',
        'aria-label': family.name + '主题',
      },
      h(
        'span',
        { class: 'theme-preview', 'data-family': family.id, 'data-scheme': 'light', 'aria-hidden': 'true' },
        h('i', { class: 'tp-bar' }),
        h('i', { class: 'tp-head' }),
        h('i', { class: 'tp-line' }),
        h('i', { class: 'tp-line tp-short' }),
        h('i', { class: 'tp-accent' }),
      ),
      h(
        'span',
        { class: 'theme-meta' },
        h('span', { class: 'theme-name', textContent: family.name }),
        h('span', { class: 'theme-en', textContent: family.en }),
      ),
      h('span', { class: 'theme-desc', textContent: family.desc }),
    ),
  );
  const el = h('div', { class: 'theme-cards', role: 'group', 'aria-label': '主题风格' }, cards);

  cards.forEach((card, index) => {
    card.addEventListener('click', (event) => {
      opts.onPick(FAMILIES[index].id, { x: event.clientX, y: event.clientY });
    });
  });

  const sync = () => {
    const theme = currentTheme();
    cards.forEach((card, index) => {
      card.setAttribute('aria-pressed', String(FAMILIES[index].id === theme.family));
      const preview = card.querySelector('.theme-preview');
      if (preview instanceof HTMLElement) preview.dataset.scheme = theme.scheme;
    });
  };
  sync();
  return { el, sync };
}

/** Light / dark switch built on the segmented control. */
export function schemeSwitch(opts: {
  onChange: (scheme: Scheme, origin: { x: number; y: number }) => void;
}): Segmented<Scheme> & { sync(): void } {
  const control = segmented<Scheme>({
    options: [
      { value: 'light', label: '亮色', icon: 'sun' },
      { value: 'dark', label: '暗色', icon: 'moon' },
    ],
    value: currentTheme().scheme,
    label: '明暗模式',
    onChange: (scheme) => opts.onChange(scheme, originOf(control.el)),
  });
  return Object.assign(control, {
    sync() {
      control.set(currentTheme().scheme, true);
    },
  });
}

/** Last pointer position inside an element — used as the reveal origin. */
export function originOf(el: HTMLElement): { x: number; y: number } {
  const rect = el.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}
