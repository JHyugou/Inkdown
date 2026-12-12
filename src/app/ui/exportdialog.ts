import { h } from '../dom';
import type { Margin, Paper, PdfOptions } from '../platform';
import { segmented } from './controls';
import { openModal } from './dialogs';

/** PDF export options dialog (paper, orientation, margins). */
export function openExportDialog(opts: { onExport(options: PdfOptions): Promise<void> }): void {
  let paper: Paper = 'a4';
  let landscape = false;
  let margin: Margin = 'normal';

  const preview = h(
    'div',
    { class: 'pdf-preview', 'aria-hidden': 'true' },
    h('div', { class: 'pdf-sheet' }, h('i'), h('i'), h('i'), h('i'), h('i'), h('i')),
  );
  const sync = () => {
    preview.dataset.paper = paper;
    preview.dataset.orientation = landscape ? 'landscape' : 'portrait';
    preview.dataset.margin = margin;
  };
  sync();

  const paperSeg = segmented<Paper>({
    options: [
      { value: 'a4', label: 'A4' },
      { value: 'letter', label: 'Letter' },
    ],
    value: paper,
    label: '纸张',
    onChange: (value) => {
      paper = value;
      sync();
    },
  });
  const orientationSeg = segmented<string>({
    options: [
      { value: 'portrait', label: '纵向' },
      { value: 'landscape', label: '横向' },
    ],
    value: 'portrait',
    label: '方向',
    onChange: (value) => {
      landscape = value === 'landscape';
      sync();
    },
  });
  const marginSeg = segmented<Margin>({
    options: [
      { value: 'narrow', label: '窄' },
      { value: 'normal', label: '标准' },
      { value: 'wide', label: '宽' },
    ],
    value: margin,
    label: '页边距',
    onChange: (value) => {
      margin = value;
      sync();
    },
  });

  const option = (label: string, control: HTMLElement) =>
    h('div', { class: 'opt-row' }, h('span', { class: 'opt-label', textContent: label }), control);

  const body = h(
    'div',
    { class: 'export-body' },
    preview,
    h(
      'div',
      { class: 'export-options' },
      option('纸张', paperSeg.el),
      option('方向', orientationSeg.el),
      option('页边距', marginSeg.el),
      h('p', {
        class: 'field-hint',
        textContent: 'PDF 按当前主题的亮色版式排版，图表与公式保持矢量清晰度。',
      }),
    ),
  );

  void openModal({
    title: '导出 PDF',
    icon: 'printer',
    className: 'export-modal',
    width: '600px',
    body,
    actions: [
      { label: '取消', value: 'cancel' },
      { label: '导出 PDF', value: 'ok', kind: 'primary', icon: 'printer', autofocus: true },
    ],
    onMount: (api) => {
      const confirm = api.foot.querySelector<HTMLButtonElement>('[data-value="ok"]');
      confirm?.addEventListener(
        'click',
        async (event) => {
          event.stopImmediatePropagation();
          event.preventDefault();
          api.setError(null);
          api.setBusy(true, '正在生成…');
          try {
            await opts.onExport({ paper, landscape, margin });
            api.close('ok');
          } catch (error) {
            api.setBusy(false, '导出 PDF');
            api.setError(error instanceof Error ? error.message : String(error));
          }
        },
        true,
      );
    },
  });
}
