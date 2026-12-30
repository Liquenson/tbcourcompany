import { defineConfig } from 'astro/config';
import { mkdir, writeFile, cp, rm, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const comingSoon = process.env.TBC_COMING_SOON !== '0';
const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#080808"><title>TBC Our Company | Próximamente</title><link rel="icon" href="/favicon.svg"><style>*{box-sizing:border-box}body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;background:linear-gradient(rgba(8,8,8,.68),rgba(11,10,9,.78)),url("/images/coming-soon-background.webp") center center/cover no-repeat,#080808;color:#eee9e1;font-family:Arial,Helvetica,sans-serif;text-align:center;padding:24px}body:before{content:"";position:fixed;inset:0;background:repeating-linear-gradient(90deg,transparent 0,transparent calc(12.5% - 1px),rgba(199,155,123,.025) 12.5%);pointer-events:none}main{position:relative;width:100%;max-width:640px}img{display:block;width:clamp(120px,40vw,260px);height:auto;margin:0 auto 8px}.company{font-size:clamp(1.1rem,4vw,1.65rem);font-weight:500;letter-spacing:.08em;margin:0 0 32px}.new-web{color:#c9aa8b;font-family:Georgia,serif;font-style:italic;font-size:clamp(1rem,3vw,1.3rem);margin:0 0 12px;font-weight:400}h1{font-size:clamp(1rem,3vw,1.4rem);font-weight:500;letter-spacing:.24em;margin:0}.socials{display:flex;justify-content:center;flex-wrap:wrap;gap:12px;margin-top:30px}a.instagram{display:inline-flex;margin-top:0;color:inherit;padding:12px;border-radius:8px}a.instagram:focus-visible{outline:2px solid #f1eee8;outline-offset:4px}a.instagram{transition:color .5s ease,transform .5s ease}a.instagram:hover{color:#c9aa8b;transform:translateY(-3px)}@media(prefers-reduced-motion:reduce){a.instagram{transition:none}}</style></head><body><main><img src="/images/tbc-logo.svg" alt="TBC OUR COMPANY"><p class="company">TBC Our Company</p><p class="new-web">Nueva web</p><h1>PRÓXIMAMENTE</h1><nav class="socials" aria-label="Redes sociales"><a class="instagram" href="https://www.instagram.com/tbcourcompany/" aria-label="Instagram de TBC OUR COMPANY" target="_blank" rel="noopener noreferrer"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="0.8" fill="currentColor" stroke="none"/></svg></a><a class="instagram" href="https://youtube.com/@tbcourcompany" aria-label="YouTube de TBC OUR COMPANY" target="_blank" rel="noopener noreferrer"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="4"/><path d="m10 9 5 3-5 3z" fill="currentColor" stroke="none"/></svg></a><a class="instagram" href="https://www.facebook.com/tbcourcompany" aria-label="Facebook de TBC OUR COMPANY" target="_blank" rel="noopener noreferrer"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path fill="currentColor" stroke="none" d="M14 22v-9h3l.5-4H14V7c0-1 .4-2 2-2h2V2h-3c-3 0-5 2-5 5v2H7v4h3v9z"/></svg></a><a class="instagram" href="https://www.tiktok.com/@tbcourcompany" aria-label="TikTok de TBC OUR COMPANY" target="_blank" rel="noopener noreferrer"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path fill="currentColor" stroke="none" d="M14 2h3c.4 3 2 4.5 5 5v3c-2 0-3.5-.6-5-1.6V16a6 6 0 1 1-6-6v3.2a2.8 2.8 0 1 0 3 2.8z"/></svg></a><a class="instagram" href="https://x.com/tbcourcompany?s=11" aria-label="X de TBC OUR COMPANY" target="_blank" rel="noopener noreferrer"><svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.9 2H22l-6.8 7.8L23.2 22h-6.3L12 14.6 5.5 22H2.3l7.3-8.4L1.9 2h6.5l4.4 6.7L18.9 2ZM17.8 20h1.7L7.4 4H5.6z"/></svg></a><a class="instagram" href="https://pin.it/7oQaM6yHl" aria-label="Pinterest de TBC OUR COMPANY" target="_blank" rel="noopener noreferrer"><svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-3.6 19.3c-.1-.8-.2-2 .1-3l1.3-5.5s-.3-.7-.3-1.7c0-1.6.9-2.8 2.1-2.8 1 0 1.4.7 1.4 1.5 0 1-.6 2.4-.9 3.7-.3 1.1.5 2 1.6 2 1.9 0 3.4-2 3.4-4.8 0-2.5-1.8-4.3-4.4-4.3-3 0-4.8 2.2-4.8 4.5 0 .9.3 1.8.8 2.3l.1.4-.3 1.1c0 .2-.2.3-.4.2-1.5-.7-2.4-2.7-2.4-4.3 0-3.5 2.6-6.7 7.4-6.7 3.9 0 6.9 2.8 6.9 6.5 0 3.9-2.5 7-5.9 7-1.1 0-2.2-.6-2.6-1.3l-.7 2.7c-.3 1-.9 2-1.4 2.8A10 10 0 1 0 12 2z"/></svg></a><a class="instagram" href="https://www.threads.com/@tbcourcompany" aria-label="Threads de TBC OUR COMPANY" target="_blank" rel="noopener noreferrer"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19.5 8C18.6 4.1 16 2 12 2 6.5 2 3.5 5.7 3.5 12S6.5 22 12 22c4.8 0 7.8-2.5 7.8-6 0-3.4-2.9-5.3-7.3-5.3-3.1 0-4.9 1.4-4.9 3.5 0 2 1.7 3.3 3.8 3.3 3.5 0 5-2.7 5-6.2 0-3.4-1.6-5.2-4.5-5.2-1.8 0-3 .8-3.8 2"/></svg></a></nav></main></body></html>`;
export default defineConfig({
  output: 'static',
  integrations: comingSoon ? [{
    name: 'tbc-coming-soon',
    hooks: {
      'astro:build:done': async ({ dir }) => {
        const root = fileURLToPath(dir);
        const pages = [];
        async function collect(folder, relative = '') {
          for (const entry of await readdir(folder, { withFileTypes: true })) {
            const path = join(relative, entry.name);
            if (entry.isDirectory()) await collect(join(folder, entry.name), path);
            else if (entry.name.endsWith('.html')) pages.push(path);
          }
        }
        await collect(root);
        for (const entry of await readdir(root)) await rm(join(root, entry), {recursive:true,force:true});
        await mkdir(join(root,'images'), {recursive:true});
        await cp('public/images/tbc-logo.svg',join(root,'images/tbc-logo.svg'));
        await cp('public/galeria/fotografias/horizontal/_A748475.webp',join(root,'images/coming-soon-background.webp'));
        await cp('public/favicon.svg',join(root,'favicon.svg'));
        for (const page of new Set([...pages,'index.html','404.html'])) {
          const path = join(root,page);
          await mkdir(join(path,'..'),{recursive:true});
          await writeFile(path,html);
        }
      }
    }
  }] : []
});
