import { h, icon } from '../dom';
import type { IconName } from '../icons';
import { enter, exit } from '../motion';

/* ------------------------------------------------------------------ */
/* Modal system — every dialog in the app is drawn by us               */
/* ------------------------------------------------------------------ */

export type ActionKind = 'primary' | 'default' | 'danger' | 'ghost';

export interface ModalAction {
  label: string;
  value: string;
  kind?: ActionKind;
  icon?: IconName;
  autofocus?: boolean;
}

export interface ModalApi {
  panel: HTMLElement;
  body: HTMLElement;
  foot: HTMLElement;
  close(value: string | null): void;
  setBusy(busy: boolean, label?: string): void;
  setError(message: string | null): void;
  /** While suspended the dialog ignores keys (a capture handler owns them). */
  suspendKeys(suspended: boolean): void;
}

export interface ModalOptions {
  title: string;
  icon?: IconName;
  body: Node | Node[] | string;
  actions: ModalAction[];
  width?: string;
  className?: string;
  dismissible?: boolean;
  onMount?: (api: ModalApi) => void;
}

interface StackEntry {
  el: HTMLElement;
  dismiss: () => void;
}

const stack: StackEntry[] = [];

/** True while at least one dialog is open (shortcuts stand down). */
export function isModalOpen(): boolean {
  return stack.length > 0;
}

function layer(): HTMLElement {
  let el = document.getElementById('layer-modals');
  if (!el) {
    el = h('div', { id: 'layer-modals', class: 'layer' });
    document.body.append(el);
  }
  return el;
}

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function openModal(options: ModalOptions): Promise<string | null> {
  return new Promise((resolve) => {
    const dismissible = options.dismissible !== false;
    const previousFocus = document.activeElement as HTMLElement | null;

    const body = h(
      'div',
      { class: 'modal-body' },
      typeof options.body === 'string'
        ? h('p', { class: 'modal-text', textContent: options.body })
        : options.body,
    );
    const errorEl = h('p', { class: 'modal-error', role: 'alert' });
    errorEl.hidden = true;
    const foot = h('div', { class: 'modal-foot' });

    const actionButtons = options.actions.map((action) =>
      h(
        'button',
        {
          type: 'button',
          class: 'btn btn-' + (action.kind ?? 'default'),
          'data-value': action.value,
          'data-autofocus': action.autofocus ? '' : null,
        },
        action.icon ? icon(action.icon) : null,
        h('span', { class: 'btn-label', textContent: action.label }),
      ),
    );

    const panel = h(
      'div',
      {
        class: 'modal' + (options.className ? ' ' + options.className : ''),
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': options.title,
        style: options.width ? { '--modal-w': options.width } : null,
      },
      h(
        'div',
        { class: 'modal-head' },
        options.icon ? icon(options.icon, 'ico modal-ico') : null,
        h('h2', { class: 'modal-title', textContent: options.title }),
        dismissible
          ? h(
              'button',
              { type: 'button', class: 'modal-close', 'aria-label': '关闭' },
              icon('close'),
            )
          : null,
      ),
      body,
      errorEl,
      foot,
    );
    const backdrop = h('div', { class: 'modal-backdrop' }, panel);

    let settled = false;
    let busy = false;
    let suspended = false;

    const entry: StackEntry = { el: backdrop, dismiss: () => close(null) };

    async function close(value: string | null): Promise<void> {
      if (settled) return;
      settled = true;
      const index = stack.indexOf(entry);
      if (index >= 0) stack.splice(index, 1);
      window.removeEventListener('keydown', onKey, true);
      await Promise.all([exit(backdrop, 'fade', 170), exit(panel, 'pop', 170)]);
      backdrop.remove();
      if (previousFocus && document.contains(previousFocus)) previousFocus.focus();
      resolve(value);
    }

    const primary = () =>
      actionButtons.find((b) => b.classList.contains('btn-primary')) ?? actionButtons[0];

    function onKey(event: KeyboardEvent): void {
      if (stack[stack.length - 1] !== entry) return;
      if (suspended || event.isComposing) return;
      const target = event.target as HTMLElement | null;
      if (event.key === 'Escape' && dismissible && !busy) {
        event.preventDefault();
        event.stopPropagation();
        close(null);
        return;
      }
      if (event.key === 'Enter' && !busy) {
        const inTextarea = target instanceof HTMLTextAreaElement;
        const inButton = target instanceof HTMLButtonElement;
        if (!inButton && (!inTextarea || event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          primary()?.click();
          return;
        }
      }
      if (event.key === 'Tab') {
        const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
          (el) => el.offsetParent !== null,
        );
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    const api: ModalApi = {
      panel,
      body,
      foot,
      close,
      setBusy(value, label) {
        busy = value;
        const dismiss = panel.querySelector<HTMLButtonElement>('.modal-close');
        if (dismiss) dismiss.disabled = value;
        actionButtons.forEach((b) => (b.disabled = value));
        const button = primary();
        if (!button) return;
        button.classList.toggle('is-busy', value);
        const labelEl = button.querySelector('.btn-label');
        if (labelEl && label !== undefined) labelEl.textContent = label;
      },
      suspendKeys(value) {
        suspended = value;
      },
      setError(message) {
        errorEl.hidden = !message;
        errorEl.textContent = message ?? '';
      },
    };

    foot.append(...actionButtons);
    actionButtons.forEach((button, index) => {
      button.addEventListener('click', () => close(options.actions[index].value));
    });
    panel.querySelector('.modal-close')?.addEventListener('click', () => close(null));
    backdrop.addEventListener('mousedown', (event) => {
      if (dismissible && !busy && event.target === backdrop) close(null);
    });

    layer().append(backdrop);
    stack.push(entry);
    window.addEventListener('keydown', onKey, true);
    options.onMount?.(api);

    void enter(backdrop, 'fade', 200);
    void enter(panel, 'pop', 300);

    requestAnimationFrame(() => {
      const preferred =
        panel.querySelector<HTMLElement>('[data-autofocus]') ??
        body.querySelector<HTMLElement>('input, textarea') ??
        primary();
      preferred?.focus();
      if (preferred instanceof HTMLInputElement) preferred.select();
    });
  });
}

/* ------------------------------------------------------------------ */
/* Ready-made dialogs                                                  */
/* ------------------------------------------------------------------ */

export function confirmDialog(opts: {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  icon?: IconName;
}): Promise<boolean> {
  return openModal({
    title: opts.title,
    icon: opts.icon ?? (opts.danger ? 'alert' : undefined),
    body: h('p', { class: 'modal-text', textContent: opts.message }),
    width: '430px',
    actions: [
      { label: opts.cancelLabel ?? '取消', value: 'cancel' },
      {
        label: opts.confirmLabel ?? '确定',
        value: 'ok',
        kind: opts.danger ? 'danger' : 'primary',
        autofocus: true,
      },
    ],
  }).then((value) => value === 'ok');
}

export function alertDialog(opts: {
  title: string;
  message: string;
  kind?: 'error' | 'info' | 'success';
  okLabel?: string;
}): Promise<void> {
  const iconName: IconName =
    opts.kind === 'error' ? 'alert' : opts.kind === 'success' ? 'checkCircle' : 'info';
  return openModal({
    title: opts.title,
    icon: iconName,
    className: 'modal-' + (opts.kind ?? 'info'),
    body: h('p', { class: 'modal-text', textContent: opts.message }),
    width: '430px',
    actions: [{ label: opts.okLabel ?? '知道了', value: 'ok', kind: 'primary', autofocus: true }],
  }).then(() => undefined);
}

export interface PromptOptions {
  title: string;
  label: string;
  initial?: string;
  placeholder?: string;
  hint?: string;
  multiline?: boolean;
  rows?: number;
  confirmLabel?: string;
  cancelLabel?: string;
  icon?: IconName;
  validate?: (value: string) => string | null;
  extra?: { label: string; value: string; kind?: ActionKind };
  /** Live preview: called with the current value on every edit. */
  preview?: (value: string, target: HTMLElement) => void;
}

export interface PromptResult {
  action: string;
  value: string;
}

/** A text prompt with validation and an optional live preview. */
export function promptDialog(opts: PromptOptions): Promise<PromptResult | null> {
  const field = opts.multiline
    ? h('textarea', {
        class: 'field-area',
        rows: opts.rows ?? 4,
        placeholder: opts.placeholder ?? '',
        spellcheck: false,
        textContent: opts.initial ?? '',
      })
    : h('input', {
        class: 'field-input',
        type: 'text',
        placeholder: opts.placeholder ?? '',
        spellcheck: false,
        value: opts.initial ?? '',
      });
  const previewEl = h('div', { class: 'field-preview' });
  previewEl.hidden = !opts.preview;

  const body = h(
    'div',
    { class: 'field' },
    h('label', { class: 'field-label', textContent: opts.label }),
    field,
    opts.hint ? h('p', { class: 'field-hint', textContent: opts.hint }) : null,
    previewEl,
  );

  return openModal({
    title: opts.title,
    icon: opts.icon,
    body,
    width: '520px',
    actions: [
      ...(opts.extra
        ? [{ label: opts.extra.label, value: opts.extra.value, kind: opts.extra.kind ?? 'ghost' as ActionKind }]
        : []),
      { label: opts.cancelLabel ?? '取消', value: 'cancel' },
      { label: opts.confirmLabel ?? '确定', value: 'ok', kind: 'primary' as ActionKind },
    ],
    onMount: (api) => {
      const read = () => (field instanceof HTMLTextAreaElement ? field.value : field.value);
      const runPreview = () => {
        if (!opts.preview) return;
        try {
          opts.preview(read(), previewEl);
        } catch {
          previewEl.replaceChildren();
        }
      };
      field.addEventListener('input', () => {
        api.setError(null);
        runPreview();
      });
      runPreview();

      const confirm = api.foot.querySelector<HTMLButtonElement>('[data-value="ok"]');
      confirm?.addEventListener(
        'click',
        (event) => {
          const problem = opts.validate?.(read()) ?? null;
          if (problem) {
            event.stopImmediatePropagation();
            event.preventDefault();
            api.setError(problem);
            field.focus();
          }
        },
        true,
      );
      requestAnimationFrame(() => field.focus());
    },
  }).then((value) => {
    if (value == null || value === 'cancel') return null;
    return { action: value, value: field instanceof HTMLTextAreaElement ? field.value : field.value };
  });
}
