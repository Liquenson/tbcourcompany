import { existsSync } from 'node:fs';
import { chromium } from 'playwright';

export function launchBrowser() {
  const localChrome = !process.env.CI && process.platform === 'linux' && !existsSync(chromium.executablePath()) &&
    existsSync('/opt/google/chrome/chrome');
  if (localChrome) {
    console.log('Chrome local con sandbox');
    return chromium.launch({ channel:'chrome', chromiumSandbox:true });
  }
  return chromium.launch();
}
