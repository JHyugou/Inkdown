import {readFileSync, writeFileSync} from 'node:fs';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
import {launch} from './launch.mjs';
import {coastline} from './coast.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const server = await createServer({root,server:{host:'127.0.0.1',port:0,strictPort:false},logLevel:'error'});
await server.listen();
const browser=await launch();
try {
  const story=readFileSync(new URL('./journal.md',import.meta.url),'utf8');
  const page=await browser.newPage({viewport:{width:1200,height:684},deviceScaleFactor:1.5, reducedMotion:'reduce'});
  await page.route('**/coast.svg',route=>route.fulfill({status:200,contentType:'image/svg+xml',body:coastline()}));
  await page.clock.setFixedTime(new Date('2026-12-12T10:00:00+08:00'));
  for (const family of ['flat','news','swiss']) {
    for(const scheme of ['light','dark']){
      await page.goto(server.resolvedUrls.local[0]);
      await page.evaluate(([family,scheme])=>{
        localStorage.setItem('mdreader.theme.v2',JSON.stringify({family,scheme}));
        localStorage.setItem('mdreader.prefs.v2',JSON.stringify({motion:false,outline:true,outlineAuto:false}));
      },[family,scheme]);
      await page.reload();
      await page.waitForFunction(()=>!!window.__mdreader);
      await page.evaluate(async text=>{
        await window.__mdreader.doc.open([new File([text],'海风手记.md',{type:'text/markdown'})]);
        document.activeElement?.blur();
        await document.fonts.ready;
        await document.querySelector('.tiptap-content img').decode();
      },story);
      await page.waitForTimeout(560);
      const shot=await page.screenshot({animations:'disabled',caret:'hide'});
      writeFileSync(new URL('../assets/'+family+'-'+scheme+'.png',import.meta.url),shot);
      console.log(family,scheme,shot.length);
      if(process.argv.includes('--one'))break;
    }
    if(process.argv.includes('--one'))break;
  }
} finally {
  await browser.close();
  await server.close();
}
