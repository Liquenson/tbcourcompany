import { chromium, devices } from 'playwright';
import { configuration } from './library.mjs';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';

const {password}=await configuration();
const child=spawn(process.execPath,['scripts/social/control-center.mjs'],{env:{...process.env,TBC_PORT:'14784'}});
try {
  const browser=await chromium.launch({channel:'chrome',chromiumSandbox:true});
  try {
    assert.equal(child.exitCode,null);
    const page=await browser.newPage({httpCredentials:{username:'tbc',password}});
    await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:14784/')?route.continue():route.abort());
    await page.goto('http://127.0.0.1:14784/library');
    for(const width of [360,768,1440]){
      await page.setViewportSize({width,height:800});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    for(const device of ['iPhone 13','iPhone 13 landscape']){
      const mobile=await browser.newPage({...devices[device],httpCredentials:{username:'tbc',password}});
      await mobile.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:14784/')?r.continue():r.abort());
      await mobile.goto('http://127.0.0.1:14784/library');
      assert(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
        [...document.querySelectorAll('figure')].every(f=>{
          const c=f.querySelector('figcaption');
          const media=f.querySelector('img,video');
          return c && c.querySelector('a').href.startsWith('https://www.instagram.com/') &&
            (!media || c.getBoundingClientRect().top>=media.getBoundingClientRect().bottom-1);
        })));
      await mobile.getByText('Copyright Center',{exact:true}).click();
      await mobile.waitForURL('**/library/copyright');
      assert(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      console.log(device,'Chrome emulation',await mobile.locator('article').count());
      await mobile.close();
    }
    await page.locator('select[name=Tipo]').selectOption({label:'Vídeo'});
    await page.getByText('Filtrar',{exact:true}).click();
    await page.waitForURL(/Tipo=V%C3%ADdeo/);
    const videos=page.locator('video');
    assert(await videos.count()>0);
    await videos.first().evaluate(async video=>{video.muted=true;await video.play();video.currentTime=video.duration/2;});
    await page.waitForFunction(()=>document.querySelector('video').readyState>=2);
    console.log('OK Chrome 360/768/1440, video',await videos.count());
  } finally {await browser.close();}
} finally {child.kill();}
