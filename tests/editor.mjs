import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { createServer } from 'vite';

let server, browser;
const sample = readFileSync(new URL('../测试文档.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
before(async () => {
  server = await createServer({ server: { port: 0, host: '127.0.0.1', strictPort: false }, logLevel: 'error' });
  await server.listen();
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  const channel = !executablePath && !existsSync(chromium.executablePath()) && process.platform === 'win32'
    ? 'msedge' : undefined;
  browser = await chromium.launch({ headless: true, executablePath, channel });
});
after(async () => { await browser?.close(); await server?.close(); });

async function app(t, init) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 760 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(8000);
  if (init) await page.addInitScript(init);
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => !!window.__mdreader);
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  return {
    page, key: combo => page.keyboard.press(combo), click: selector => page.locator(selector).first().click(),
    load: text => page.evaluate(text => window.__mdreader.load(text), text),
    raw: () => page.evaluate(() => window.__mdreader.doc.text()),
    dirty: () => page.evaluate(() => window.__mdreader.doc.dirty),
    until: callback => page.waitForFunction(callback),
  };
}

test('Opening, searching, switching views and exporting never modify the original', async t => {
  const { page, load, key, raw, dirty, click } = await app(t);
  await load(sample);
  assert.equal(await page.locator('.outline-item').count(), 14);
  await page.locator('.mermaid-diagram svg').nth(1).waitFor();
  assert.equal(await page.locator('.katex').count(), 5);
  assert.equal(await page.locator('[data-cmd=undo]').isDisabled(), true);
  await key('Control+f');
  await page.locator('.find-input').first().fill('测试');
  assert.equal(await page.locator('.find-status').textContent(), '1 / 8');
  await key('Shift+Enter');
  assert.equal(await page.locator('.find-status').textContent(), '8 / 8');
  const html = await page.evaluate(() => window.__mdreader.html());
  assert.doesNotMatch(html, /find-hit|code-tools|contenteditable|data-placeholder|<textarea/);
  assert.match(html, /mermaid-figure/);
  await key('Escape');
  for (const mode of ['split', 'source', 'rich']) {
    await click('[data-cmd=' + mode + ']');
    assert.equal(await raw(), sample);
    assert.equal(await dirty(), false);
  }
});

test('Replace all spans marks, respects cells and undoes in one step in both editors', async t => {
  const { page, load, key, click, raw, dirty } = await app(t);
  const initial = '# One\n\n甲**乙**丙 aaa AAA\n\n| A | B |\n| --- | --- |\n| aaa | aaa |\n';
  await load(initial);
  await key('Control+h');
  const search = page.locator('.find-input').first();
  await search.fill('甲乙丙');
  assert.equal(await page.locator('.find-status').textContent(), '1 / 1');
  await search.fill('AB');
  assert.equal(await page.locator('.find-status').textContent(), '无结果');
  await search.fill('aaa');
  await click('[aria-label="区分大小写"]');
  assert.equal(await page.locator('.find-status').textContent(), '1 / 3');
  for (const mode of ['rich', 'source']) {
    if (mode === 'source') {
      await click('[data-cmd=source]');
      await key('Control+h');
      await search.fill('aaa');
    }
    await page.locator('.find-input').nth(1).fill('new');
    await click('.replace-line button:last-child');
    assert.equal((await raw()).match(/new/g)?.length, 3);
    assert.match(await raw(), /AAA/);
    await key('Escape');
    await key('Control+z');
    assert.equal(await raw(), initial);
    assert.equal(await dirty(), false);
  }
});

test('Tabs preserve independent text, selections, undo, prompts and live Markdown preview', async t => {
  const { page, key, click, until, raw } = await app(t);
  await page.keyboard.insertText('甲文档');
  await key('Control+n');
  assert.equal(await raw(), '');
  assert.equal(await page.locator('[data-cmd=undo]').isDisabled(), true);
  await click('[data-cmd=split]');
  await page.keyboard.insertText('# 乙文档\n\n**第二份**');
  await until(() => document.querySelector('.tiptap-content strong')?.textContent === '第二份');
  assert.equal(await page.locator('.tiptap-content').getAttribute('contenteditable'), 'false');
  await key('Control+Tab');
  assert.equal(await raw(), '甲文档');
  await key('Control+z');
  assert.equal(await raw(), '');
  await key('Control+y');
  assert.equal(await raw(), '甲文档');
  await key('Control+Shift+Tab');
  assert.equal(await raw(), '# 乙文档\n\n**第二份**');
  await key('Control+w');
  await click('[data-value=cancel]');
  assert.equal(await page.locator('.document-tab').count(), 2);
  await key('Control+w');
  await click('[data-value=discard]');
  await until(() => window.__mdreader.doc.tabs.length === 1);
  assert.equal(await raw(), '甲文档');
});

test('YAML, escaped table cells, nested fences, images and Mermaid survive rich edits', async t => {
  const { page, load, raw, click } = await app(t);
  const s = '---\ntitle: 笔记\ntags: [a, b]\n---\n\n# 笔记\n\n| L | R |\n| :--- | ---: |\n| a\\|b | x<br>y |\n\n![图](a.png)\n\n正文\n\n````md\n```\n````\n\n```mermaid\ngraph TD\n A-->B\n```';
  await load(s);
  await click('.mermaid-btn');
  await page.locator('.mermaid-source').fill('graph TD\n  X-->Y');
  const changed = await raw();
  assert.match(changed, /X-->Y/);
  assert.ok(changed.startsWith(s.slice(0, s.indexOf('graph TD'))));
  await page.evaluate(() => {
    const e = window.__mdreader.editor;
    let pos;
    e.state.doc.descendants((node, n) => { if (node.type.name === 'tableCell') pos = n + 2; });
    e.chain().setTextSelection(pos).toggleHeaderRow().run();
  });
  assert.doesNotMatch(await raw(), /\[table\]/);
  assert.match(await raw(), /a\\\|b/);
});

test('Command palette jumps to headings, outline filters, find closes before focus mode', async t => {
  const { page, key, load, click, until } = await app(t);
  await load('# 甲\n\n内容\n\n## 乙\n\n结束');
  await key('Control+p');
  await page.locator('.command-modal input').fill('@乙');
  await key('Enter');
  await until(() => window.__mdreader.editor.state.selection.$from.parent.textContent === '乙');
  await click('.outline-search');
  await page.locator('.outline-filter').fill('甲');
  assert.equal(await page.locator('.outline-item:visible').count(), 1);
  await key('Escape');
  await key('Control+Shift+f');
  await key('Control+f');
  await key('Escape');
  assert.equal(await page.locator('.app.focus-mode').count(), 1);
  await key('Escape');
  assert.equal(await page.locator('.app.focus-mode').count(), 0);
});

test('Source navigation skips YAML and fenced headings, go-to-line validates input', async t => {
  const { page, key, click, load, raw, dirty } = await app(t);
  const initial = '---\ntitle: 说明\n---\n\n# 标题\n\n```md\n# 示例\n```\n\n## 结尾\n';
  await load(initial);
  await key('Control+g');
  await page.locator('.field-input').fill('200');
  await key('Enter');
  await page.locator('.modal-error:visible').waitFor();
  await page.locator('.field-input').fill('8');
  await key('Enter');
  await page.waitForFunction(() => window.__mdreader.doc.source.cursor.line === 8);
  await click('[data-cmd=source]');
  await click('.outline-item[data-level="2"]');
  assert.equal(await page.evaluate(() => window.__mdreader.doc.source.cursor.line), 11);
  assert.equal(await raw(), initial);
  assert.equal(await dirty(), false);
});

test('Inline images round trip and HTML contains standalone formula fonts', async t => {
  const { page, key, click, raw, load } = await app(t);
  await load('行内 $a+b$ 公式\n\n图片');
  await key('Control+End');
  const picker = page.waitForEvent('filechooser');
  await click('[data-cmd=image]');
  await (await picker).setFiles('src-tauri/icons/32x32.png');
  await page.locator('.tiptap-content img').waitFor();
  const text = await raw();
  assert.ok(text.includes('data:image/png;base64,'));
  await load(text);
  await page.waitForFunction(() => document.querySelector('.tiptap-content img')?.naturalWidth === 32);
  const download = page.waitForEvent('download');
  await click('.tool-menu');
  await click('.menu-pop button');
  const html = readFileSync(await (await download).path(), 'utf8');
  assert.match(html, /data:font\/woff2;base64,/);
  assert.match(html, /src="data:image\/png;base64,/);
  assert.doesNotMatch(html, /cdn\.jsdelivr|<script|<textarea|\.ttf|code-tools/);
});

test('Toolbars fit the minimum and default window sizes in all themes', async t => {
  const { page } = await app(t);
  for (const family of ['flat', 'news', 'swiss']) {
    await page.evaluate(f => document.documentElement.dataset.family = f, family);
    for (const width of [640, 781, 990, 1081, 1100, 1400]) {
      await page.setViewportSize({ width, height: 700 });
      const fits = await page.locator('.toolbar').evaluate(el => el.scrollWidth <= el.clientWidth);
      assert.ok(fits, family + ' at ' + width);
    }
  }
});

test('Browser file picker reads multiple documents, preserves BOM and CRLF, and downloads Save As', async t => {
  const { page, key, raw, until } = await app(t);
  const picker = page.waitForEvent('filechooser');
  await key('Control+o');
  const file = '\uFEFF# 文章\r\n\r\n内容\r\n';
  await (await picker).setFiles([
    { name: 'one.md', mimeType: 'text/markdown', buffer: Buffer.from('文档一') },
    { name: 'two.md', mimeType: 'text/markdown', buffer: Buffer.from(file) },
  ]);
  await until(() => window.__mdreader.doc.name === 'two.md');
  assert.equal(await raw(), '# 文章\n\n内容\n');
  await key('Control+Shift+s');
  await page.locator('.field-input').fill('新名字');
  const download = page.waitForEvent('download');
  await key('Enter');
  const saved = await download;
  assert.equal(saved.suggestedFilename(), '新名字.md');
  assert.equal(readFileSync(await saved.path(), 'utf8'), file);
  await key('Control+Tab');
  assert.equal(await raw(), '文档一');
});

test('Unclean exit recovers unsaved source as a new local copy', async t => {
  const { page, key, click, until, raw, dirty } = await app(t);
  await key('Control+Alt+3');
  await page.keyboard.insertText('手记\n\n  **不要丢失空格**\n');
  await page.waitForTimeout(850);
  await page.reload();
  await click('[data-value=later]');
  await click('.doc-title');
  await page.locator('.file-menu .menu-item').filter({ hasText: '找回未保存的草稿' }).click();
  await click('[data-value=recover]');
  await until(() => window.__mdreader.doc.dirty);
  assert.equal(await dirty(), true);
  assert.equal(await raw(), '手记\n\n  **不要丢失空格**\n');
  assert.equal(await page.evaluate(() => window.__mdreader.doc.path), null);
  await key('Control+w');
  await click('[data-value=discard]');
  await until(() => !window.__mdreader.doc.anyDirty);
  await page.reload();
  await until(() => !!window.__mdreader);
  await page.waitForTimeout(100);
  assert.equal(await page.locator('[data-value=recover]').count(), 0);
});

test('Desktop bridge guards stale files and keeps unsaved changes after cancel or errors', async t => {
  const { page, key, click, until, dirty, raw } = await app(t, () => {
    window.disk = { 'a.md': 'initial' };
    window.saves = [];
    window.__TAURI_INTERNALS__ = {
      metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
      transformCallback: () => 1,
      invoke: async (cmd, args) => {
        if (cmd === 'startup_file') return 'a.md';
        if (cmd === 'read_text_file') return window.disk[args.path];
        if (cmd === 'plugin:dialog|save') return window.saves.shift() ?? null;
        if (cmd === 'write_text_file') {
          if (args.path === 'err.md') throw new Error('只读');
          if (args.expected !== undefined && args.expected !== window.disk[args.path]) return false;
          window.disk[args.path] = args.content;
          return true;
        }
        return null;
      },
    };
  });
  await until(() => window.__mdreader.doc.path === 'a.md');
  await key('Control+End');
  await page.keyboard.insertText(' edited');
  await page.evaluate(() => window.disk['a.md'] = 'external');
  await key('Control+s');
  await click('[data-value=cancel]');
  assert.equal(await dirty(), true);
  assert.equal(await page.evaluate(() => window.disk['a.md']), 'external');
  await page.evaluate(() => window.saves.push('err.md', 'copy.md'));
  await key('Control+Shift+s');
  await until(() => !!document.querySelector('.toast.is-error'));
  assert.equal(await dirty(), true);
  await key('Control+s');
  await click('[data-value=as]');
  await until(() => window.__mdreader.doc.path === 'copy.md');
  assert.equal(await dirty(), false);
  assert.equal(await page.evaluate(() => window.disk['copy.md']), await raw());
  assert.equal(await page.evaluate(() => window.disk['a.md']), 'external');
  await click('.doc-title');
  assert.equal(await page.locator('.file-menu small').count(), 2);
  await key('Escape');
  await click('[data-cmd=settings]');
  await click('[data-tab=files]');
  await click('[aria-label=自动保存文件]');
  await click('[data-value=done]');
  await click('.tiptap-content p');
  await key('Control+End');
  await page.keyboard.insertText(' 自动保存');
  await until(() => window.disk['copy.md'].endsWith('自动保存'));
  assert.equal(await dirty(), false);
  await page.keyboard.insertText(' 再编辑');
  await page.evaluate(() => window.disk['copy.md'] = 'another edit');
  await until(() => !!window.__mdreader.doc.active.autoPaused);
  assert.equal(await dirty(), true);
  assert.equal(await page.evaluate(() => window.disk['copy.md']), 'another edit');
});
