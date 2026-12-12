import {rolldown} from 'rolldown';
import {fileURLToPath} from 'node:url';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {dirname,join,relative} from 'node:path';

const input=fileURLToPath(new URL('./trial.js',import.meta.url));
const file=fileURLToPath(new URL('../assets/trial.js',import.meta.url));
const bundle=await rolldown({input,transform:{define:{'process.env.NODE_ENV':'"production"'}}});
const {output}=await bundle.write({file,format:'iife',minify:true,banner:'/*! Third-party licenses in ../NOTICES.txt. See tools/trial.js for the source. */'});
await bundle.close();
const used=new Map();
for(const modulePath of Object.keys(output[0].modules)) {
  if(!modulePath.includes('node_modules'))continue;
  let dir=dirname(modulePath);
  while(dir!==dirname(dir)){
    const pkg=join(dir,'package.json');
    if(existsSync(pkg)){
      const meta=JSON.parse(readFileSync(pkg,'utf8'));
      if(meta.name){
        const license=['LICENSE','LICENSE.md','LICENSE.txt','LICENSE-MIT','LICENSE-MIT.txt','license','LICENCE'].map(f=>join(dir,f)).find(existsSync);
        if(!license)console.log('License file unavailable:',meta.name);
        used.set(meta.name,[meta.name+' '+meta.version,meta.license,license?readFileSync(license,'utf8').trim():meta.repository?.url].join('\n'));
        break;
      }
    }
    dir=dirname(dir);
  }
}
writeFileSync(new URL('../NOTICES.txt',import.meta.url),'Inkdown website · Markdown playground\n\n'+[...used.values()].sort().join('\n\n-----------------\n\n')+'\n');
console.log(relative(process.cwd(),file),output[0].code.length,'bytes',used.size,'dependencies');
