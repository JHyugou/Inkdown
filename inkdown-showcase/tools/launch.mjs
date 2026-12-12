import {chromium} from 'playwright';
import {existsSync} from 'node:fs';
export function launch(){
  const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  const channel=!executablePath&&!existsSync(chromium.executablePath())&&process.platform==='win32'?'msedge':undefined;
  return chromium.launch({headless:true,executablePath,channel});
}
