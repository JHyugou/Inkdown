// Run the packaged Windows app with a disposable WebView2 profile and fixture.
// This script only starts and shuts down its own child process.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright';

if (process.platform !== 'win32') throw new Error('Windows WebView2 required');
const server = createServer().listen(0, '127.0.0.1');
await once(server, 'listening');
const port = server.address().port;
server.close();
const dir = await mkdtemp(join(tmpdir(), 'inkdown-app-'));
const file = join(dir, '桌面读写.md');
const original = '\uFEFF# 桌面读写\r\n\r\n![插图](pic.png)\r\n\r\n正文\r\n';
await writeFile(file, original);
await copyFile('src-tauri/icons/32x32.png', join(dir, 'pic.png'));
const app = spawn(resolve('src-tauri/target/release/mdreader.exe'), [file], {
  windowsHide: true,
  env: {
    ...process.env,
    WEBVIEW2_USER_DATA_FOLDER: join(dir, 'profile'),
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-address=127.0.0.1 --remote-debugging-port=' + port,
  },
});
let browser;
const exited = once(app, 'exit');
try {
  const url = 'http://127.0.0.1:' + port;
  for (let i = 0; i < 100; i++) {
    if (app.exitCode != null) throw new Error('App exited with code ' + app.exitCode);
    try {
      const tabs = await (await fetch(url + '/json/list')).json();
      if (tabs.some(tab => tab.type === 'page' && tab.url.includes('tauri.localhost'))) break;
    } catch { /* WebView2 is starting up */ }
    await sleep(150);
  }
  browser = await chromium.connectOverCDP(url, { timeout: 5000 });
  const page = browser.contexts()[0].pages().find(page => page.url().includes('tauri.localhost'));
  assert.ok(page, 'Application WebView should be available');
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.locator('.doc-name').filter({ hasText: '桌面读写.md' }).waitFor();
  await page.waitForFunction(() => document.querySelector('.tiptap-content img')?.naturalWidth === 32);
  assert.equal(await page.locator('.win-controls button').count(), 3);
  assert.equal(await page.evaluate(() => typeof window.__mdreader), 'undefined');
  console.log('PASS  Command-line open, relative image, production shell');

  await page.locator('[data-cmd=split]').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
  await page.keyboard.insertText('## 保存测试');
  await page.locator('.tiptap-content h2').waitFor();
  await page.keyboard.press('Control+s');
  await page.locator('.toast.is-success').waitFor();
  assert.equal(await readFile(file, 'utf8'), original + '\r\n## 保存测试');
  console.log('PASS  Split editor and UTF-8 BOM/CRLF save to disk');

  await writeFile(file, '外部改动');
  await page.keyboard.insertText('本地改动');
  await page.keyboard.press('Control+s');
  await page.locator('[data-value=cancel]').click();
  await page.locator('.modal').waitFor({ state: 'detached' });
  assert.equal(await readFile(file, 'utf8'), '外部改动');
  await page.locator('.doc-dirty.is-on').waitFor();
  console.log('PASS  Disk conflict cancels without overwriting');

  // Exercise the native PDF command directly, avoiding the OS file picker.
  const pdf = join(dir, '导出.pdf');
  await page.evaluate(async path => {
    document.documentElement.dataset.export = 'pdf';
    try {
      await window.__TAURI__.core.invoke('export_pdf', { path, options: { paper: 'a4', landscape: false, margin: 'normal' } });
    } finally { delete document.documentElement.dataset.export; }
  }, pdf);
  const bytes = await readFile(pdf);
  assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
  assert.ok(bytes.length > 2000);
  console.log('PASS  WebView2 PDF export (' + bytes.length + ' bytes)');
  assert.deepEqual(errors, []);
  await page.locator('.win-close').click();
  await page.locator('[data-value=cancel]').click();
  await page.locator('.modal').waitFor({ state: 'detached' });
  await page.locator('.win-close').click();
  await page.locator('[data-value=discard]').click();
  const status = await Promise.race([exited, sleep(5000, null, { ref: false })]);
  assert.equal(status?.[0], 0);
  console.log('PASS  Cancel and discard on window close');
} finally {
  if (app.exitCode === null) app.kill();
  await exited;
  await browser?.close().catch(() => {});
  if (resolve(dir).startsWith(resolve(tmpdir(), 'inkdown-app-'))) {
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
