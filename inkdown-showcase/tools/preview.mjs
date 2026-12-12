// File-only preview server bound to this computer. No routes outside the release.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';

const types={'.html':'text/html; charset=utf-8','.txt':'text/plain; charset=utf-8',
  '.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
  '.svg':'image/svg+xml','.png':'image/png','.exe':'application/octet-stream','.msi':'application/octet-stream'};
const port=Number(process.env.PORT||4186);
const base=process.argv.includes('--unpacked')?new URL('../dist/check/',import.meta.url):new URL('../',import.meta.url);
const files=/^(?:index\.html|config\.js|main\.js|styles\.css|NOTICES\.txt|assets\/[\w.-]+\.(?:js|svg|png)|downloads\/[\w.-]+\.(?:exe|msi))$/;
createServer(async(req,res)=>{
  const pathname=req.url.split('?')[0];
  const name=pathname==='/'?'index.html':pathname.slice(1);
  if(!files.test(name)||!['GET','HEAD'].includes(req.method)){
    res.writeHead(404).end();return;
  }
  try {
    const data=await readFile(new URL(name,base));
    if(name.startsWith('downloads/'))res.setHeader('Content-Disposition','attachment');
    res.writeHead(200,{'Content-Type':types[extname(name)],'Content-Length':data.length,'Cache-Control':'no-cache'});
    res.end(req.method==='HEAD'?undefined:data);
  } catch {
    res.writeHead(404).end();
  }
}).listen(port,'127.0.0.1',()=>console.log('Inkdown  http://127.0.0.1:'+port+'/'));
