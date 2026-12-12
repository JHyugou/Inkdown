/**
 * Platform adapter.
 *
 * In the Tauri desktop shell every file / window / print operation goes
 * through the native APIs. In a plain browser (dev preview) the same calls
 * fall back to web equivalents so the UI stays fully exercisable.
 */

export const isTauri = (): boolean =>
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export interface FileFilter {
  name: string;
  extensions: string[];
}

export interface OpenedFile {
  path: string;
  name: string;
  content: string;
}

export type Paper = 'a4' | 'letter';
export type Margin = 'narrow' | 'normal' | 'wide';

export interface PdfOptions {
  paper: Paper;
  landscape: boolean;
  margin: Margin;
}

const MD_FILTERS: FileFilter[] = [
  { name: 'Markdown', extensions: ['md', 'markdown', 'mdown', 'mkd', 'txt'] },
];
const HTML_FILTERS: FileFilter[] = [{ name: 'HTML', extensions: ['html', 'htm'] }];
const PDF_FILTERS: FileFilter[] = [{ name: 'PDF', extensions: ['pdf'] }];

export function baseName(path: string): string {
  return path.split(/[\\/]/).pop() || path;
}

export function stripExtension(name: string): string {
  return name.replace(/\.(md|markdown|mdown|mkd|txt|html?|pdf)$/i, '') || name;
}

async function tauri() {
  const [dialog, core] = await Promise.all([
    import('@tauri-apps/plugin-dialog'),
    import('@tauri-apps/api/core'),
  ]);
  return { ...dialog, ...core };
}

export function pickFiles(accept: string, multiple = false): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.style.display = 'none';
    const finish = (files: File[]) => {
      input.remove();
      resolve(files);
    };
    input.addEventListener('change', () => finish(Array.from(input.files ?? [])));
    input.addEventListener('cancel', () => finish([]));
    document.body.append(input);
    input.click();
  });
}

function downloadBlob(name: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.style.display = 'none';
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function pickDocuments(): Promise<(File | string)[]> {
  if (isTauri()) {
    const { open } = await tauri();
    return (await open({ multiple: true, directory: false, filters: MD_FILTERS })) ?? [];
  }
  return pickFiles('.md,.markdown,.mdown,.mkd,.txt,text/markdown,text/plain', true);
}

export async function readImage(path: string, document?: string): Promise<string> {
  const { invoke } = await tauri();
  return invoke<string>('read_image', { path, document });
}

export async function watchFileDrop(onDrop: (paths: string[]) => void, hover: (on: boolean) => void) {
  if (!isTauri()) return;
  const { getCurrentWindow } = await import('@tauri-apps/api/window');
  await getCurrentWindow().onDragDropEvent(({ payload }) => {
    if (payload.type === 'over') return;
    hover(payload.type === 'enter');
    if (payload.type === 'drop') onDrop(payload.paths);
  });
}

/** Read a file by path. Desktop only — used for files passed on the CLI. */
export async function readFileAt(path: string): Promise<OpenedFile> {
  const { invoke } = await tauri();
  const content = await invoke<string>('read_text_file', { path });
  return { path, name: baseName(path), content };
}

/** File handed to the app on the command line (e.g. opened from Explorer). */
export async function startupFile(): Promise<string | null> {
  if (!isTauri()) return null;
  const { invoke } = await tauri();
  return (await invoke<string | null>('startup_file')) ?? null;
}

/** Ask for a destination path. In the browser this is just the file name. */
export async function pickSavePath(
  kind: 'md' | 'html' | 'pdf',
  defaultName: string,
): Promise<string | null> {
  if (!isTauri()) return defaultName;
  const { save } = await tauri();
  const filters = kind === 'md' ? MD_FILTERS : kind === 'html' ? HTML_FILTERS : PDF_FILTERS;
  return await save({ filters, defaultPath: defaultName });
}

export async function writeTextFile(
  path: string,
  content: string,
  type = 'text/markdown;charset=utf-8',
  expected?: string,
): Promise<boolean> {
  if (isTauri()) {
    const { invoke } = await tauri();
    return invoke<boolean>('write_text_file', { path, content, expected });
  }
  downloadBlob(baseName(path), content, type);
  return true;
}

/** Write a PDF. Desktop: silent WebView2 print-to-PDF. Browser: print dialog. */
export async function printToPdf(path: string, options: PdfOptions): Promise<void> {
  if (isTauri()) {
    const { invoke } = await tauri();
    await invoke('export_pdf', { path, options });
    return;
  }
  window.print();
}

export interface WindowChrome {
  minimize(): void;
  toggleMaximize(): Promise<boolean>;
  close(): void;
  isMaximized(): Promise<boolean>;
  onResized(handler: () => void): Promise<() => void>;
}

/** Native window controls; resolves to null outside the desktop shell. */
export async function getWindowChrome(): Promise<WindowChrome | null> {
  if (!isTauri()) return null;
  const { getCurrentWindow } = await import('@tauri-apps/api/window');
  const win = getCurrentWindow();
  return {
    minimize: () => void win.minimize(),
    toggleMaximize: async () => {
      await win.toggleMaximize();
      return await win.isMaximized();
    },
    close: () => void win.close(),
    isMaximized: () => win.isMaximized(),
    onResized: (handler) => win.onResized(() => handler()),
  };
}

/** Subscribe to the window close request. Returns an unsubscribe function. */
export async function onCloseRequested(
  handler: () => Promise<boolean> | boolean,
): Promise<() => void> {
  if (!isTauri()) return () => undefined;
  const { getCurrentWindow } = await import('@tauri-apps/api/window');
  const win = getCurrentWindow();
  return await win.onCloseRequested(async (event) => {
    const allow = await handler();
    if (!allow) event.preventDefault();
  });
}
