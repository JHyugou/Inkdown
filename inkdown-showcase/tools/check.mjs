import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {launch} from './launch.mjs';

const browser=await launch();
const url=process.env.SHOWCASE_URL || new URL('../index.html',import.meta.url).href;
const errors=[];
async function open(width,height,reduce=true){
  const page=await browser.newPage({viewport:{width,height}, reducedMotion:reduce?'reduce':'no-preference',acceptDownloads:true});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('requestfailed',req=>{if(!req.failure().errorText.includes('ABORTED'))errors.push(req.url())});
  page.setDefaultTimeout(4200);
  await page.goto(url);
  await page.locator('.prose .tiptap').waitFor();
  return page;
}
const pass=label=>console.log('PASS',label);
async function save(page,selector){
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator(selector).first().click()]);
  return readFileSync(await download.path());
}
try{
  const page=await open(1366,870,false);
  const at=s=>page.locator(s).first(),click=s=>at(s).click(),press=k=>page.keyboard.press(k);
  await page.waitForTimeout(1520);
  const release=await page.evaluate(()=>window.INKDOWN_RELEASE);
  assert.equal(release.repository,'https://github.com/JHyugou/Inkdown');
  for(const link of await page.locator('[data-repo]').all()){
    assert.equal(await link.getAttribute('href'),release.repository);
    assert.equal(await link.getAttribute('target'),'_blank');
  }
  await click('.version');
  await click('#release [data-open]');
  await at('#download[open]').waitFor();
  for(const key of ['exe','msi']){
    const selector='[data-file='+key+']';
    const href=await at(selector).getAttribute('href');
    const filename='Inkdown_'+release.version+(key==='exe'?'_x64-setup.exe':'_x64_en-US.msi');
    if(href.startsWith('./downloads/')){
      assert.equal(href,'./downloads/'+filename);
      const original=readFileSync(new URL(href,url));
      assert((await save(page,selector)).equals(original),'installer bytes differ');
    }else{
      assert.equal(href,release.repository+'/releases/download/v'+release.version+'/'+filename);
    }
  }
  await press('Escape');
  pass('GitHub links, version notes and both installer targets');
  await click('nav a[href="#themes"]');
  await page.waitForTimeout(720);
  for(const family of ['news','swiss','flat']){
    await click('.gallery [data-style='+family+']');
    await page.waitForFunction(id=>document.documentElement.dataset.family===id,family);
    for(const scheme of ['dark','light']){
      await click('.gallery [data-light='+scheme+']');
      await page.waitForFunction(id=>document.documentElement.dataset.scheme===id,scheme);
      await page.waitForFunction(()=>document.querySelector('#screen').naturalWidth===1800);
      assert((await at('#screen').getAttribute('src')).endsWith(family+'-'+scheme+'.png'));
      await page.waitForTimeout(130);
    }
  }
  await page.waitForTimeout(750);
  pass('three styles and both color schemes');
  await click('.gallery .compare');
  const range=at('.gallery input[type=range]');
  const rect=await range.boundingBox();
  await page.mouse.move(rect.x+rect.width/2,rect.y+75);
  await page.mouse.down();
  await page.mouse.move(rect.x+rect.width*.7,rect.y+72,{steps:13});
  await page.mouse.up();
  assert(Number(await range.inputValue())>60);
  await click('.expand');
  await at('#viewer[open]').waitFor();
  assert.equal(await at('#viewer input').inputValue(),await range.inputValue());
  await click('#viewer .compare');
  await click('#magnify');
  assert(await at('#viewer.zoomed').count());
  await click('#magnify');
  await press('ArrowRight');
  await page.waitForFunction(()=>document.documentElement.dataset.family==='news');
  await press('Escape');
  await click('[data-style=flat]');
  await page.waitForTimeout(780);
  pass('drag comparison, gallery zoom and keyboard nav');
  await click('nav a[href="#try"]');
  await page.waitForTimeout(850);
  const original=await at('#source').inputValue();
  await click('[data-mode=rich]');
  await at('#rich .tiptap[contenteditable=true]').waitFor();
  await page.locator('#rich input[type=checkbox]').nth(1).check();
  await click('[data-mode=split]');
  const text=await at('#source').inputValue();
  assert.match(text,/\[x\] 拍下灯塔的日落/);
  await at('#source').fill('# 新稿\n\n一段文字');
  await page.waitForFunction(()=>document.querySelector('.tiptap h1')?.textContent==='新稿');
  await at('#source').evaluate(el=>{el.focus();el.setSelectionRange(6,10)});
  await click('[data-tool=bold]');
  const bold=await at('#source').inputValue();
  assert.equal(bold,'# 新稿\n\n**一段文字**');
  await click('[data-mode=source]');
  assert.equal((await save(page,'#save')).toString(),bold);
  await click('#reset');
  await click('#confirm .secondary');
  assert.equal(await at('#source').inputValue(),bold);
  await click('#reset');
  await click('#reset-ok');
  assert.equal(await at('#source').inputValue(),original);
  pass('visual tasks, mode changes, live Markdown, format, cancel/reset, file download');
  await click('nav [href="#faq"]');
  await page.waitForTimeout(760);
  await click('summary');
  await page.waitForTimeout(450);
  await at('details[open] p').waitFor();
  await click('summary');
  await page.waitForTimeout(450);
  assert.equal(await page.locator('details[open]').count(),0);
  await click('#motion');
  assert(await page.evaluate(()=>document.documentElement.classList.contains('no-motion')));
  await click('.back');
  assert.equal(await page.evaluate(()=>window.scrollY),0);
  pass('FAQ, motion preference, back to top');
  await page.close();

  const mobile=await open(390,844);
  await mobile.locator('#menu-toggle').click();
  await mobile.locator('nav a[href="#try"]').click();
  assert.equal(await mobile.locator('#menu-toggle').getAttribute('aria-expanded'),'false');
  await mobile.locator('[data-mode=rich]').click();
  assert(await mobile.locator('#rich [contenteditable=true]').isVisible());
  for(const width of [320,360,375,390,414,540,550,600,760,768,820,960,1024,1152,1280,1536,1920]){
    await mobile.setViewportSize({width,height:860});
    const result=await mobile.evaluate(()=>{
      const out=[...document.querySelectorAll('.switchboard,.mode-choices,.pad-toolbar, .nav-shell, .hero-actions, .footer-actions,.gallery-tools, .gallery .families')].filter(el=>el.scrollWidth>el.clientWidth+3).map(el=>el.className);
      const left=document.querySelector('.gallery .families').getBoundingClientRect();
      const right=document.querySelector('.gallery-tools').getBoundingClientRect();
      if(left.right>right.left+1)out.push('switchboard collision');
      if(document.documentElement.scrollWidth>innerWidth) out.push('page overflow');
      return out;
    });
    assert.deepEqual(result,[],width+'px overflow '+result.join(','));
  }
  await mobile.close();
  pass('responsive controls from 320px to 1920px and reduced motion');
  assert.deepEqual(errors,[]);
  pass('no failed requests or unhandled page errors');
}finally{await browser.close()}
