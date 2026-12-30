import { defineConfig } from 'astro/config';
import { mkdir, writeFile, cp, rm, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const comingSoon = process.env.TBC_COMING_SOON !== '0';
const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#080909"><title>TBC Our Company | Próximamente</title><link rel="icon" href="/favicon.svg"><style>*{box-sizing:border-box}body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;background:linear-gradient(rgba(8,9,9,.68),rgba(8,9,9,.78)),url("/images/coming-soon-background.webp") center center/cover no-repeat,#080909;color:#f4f4f1;font-family:Arial,Helvetica,sans-serif;text-align:center;padding:24px}body:before{content:"";position:fixed;inset:0;background:repeating-linear-gradient(90deg,transparent 0,transparent calc(12.5% - 1px),rgba(255,255,255,.025) 12.5%);pointer-events:none}main{position:relative;width:100%;max-width:640px}img{display:block;width:clamp(120px,40vw,260px);height:auto;margin:0 auto 8px}.company{font-size:clamp(1.1rem,4vw,1.65rem);font-weight:500;letter-spacing:.08em;margin:0 0 32px}.new-web{color:#a6b8a8;font-family:Georgia,serif;font-style:italic;font-size:clamp(1rem,3vw,1.3rem);margin:0 0 12px;font-weight:400}h1{font-size:clamp(1rem,3vw,1.4rem);font-weight:500;letter-spacing:.24em;margin:0}.socials{display:flex;justify-content:center;flex-wrap:wrap;gap:12px;margin-top:30px}a.instagram{display:inline-flex;margin-top:0;color:inherit;padding:12px;border-radius:8px}a.instagram:focus-visible{outline:2px solid #fff;outline-offset:4px}a.instagram{transition:color .5s ease,transform .5s ease}a.instagram:hover{color:#a6b8a8;transform:translateY(-3px)}@media(prefers-reduced-motion:reduce){a.instagram{transition:none}}</style></head><body><main><img src="/images/tbc-logo.svg" alt="TBC OUR COMPANY"><p class="company">TBC Our Company</p><p class="new-web">Nueva web</p><h1>PRÓXIMAMENTE</h1><nav class="socials" aria-label="Redes sociales"><a class="instagram" href="https://www.instagram.com/tbcourcompany/" aria-label="Instagram de TBC OUR COMPANY" target="_blank" rel="noopener noreferrer"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="0.8" fill="currentColor" stroke="none"/></svg></a><a class="instagram" href="https://youtube.com/@tbcourcompany" aria-label="YouTube de TBC OUR COMPANY" target="_blank" rel="noopener noreferrer"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="4"/><path d="m10 9 5 3-5 3z" fill="currentColor" stroke="none"/></svg></a><a class="instagram" href="https://www.facebook.com/share/1ABsDsyoSL/?mibextid=wwXIfr" aria-label="Facebook de TBC OUR COMPANY" target="_blank" rel="noopener noreferrer"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path fill="currentColor" stroke="none" d="M14 22v-9h3l.5-4H14V7c0-1 .4-2 2-2h2V2h-3c-3 0-5 2-5 5v2H7v4h3v9z"/></svg></a><a class="instagram" href="https://www.tiktok.com/@tbcourcompany" aria-label="TikTok de TBC OUR COMPANY" target="_blank" rel="noopener noreferrer"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path fill="currentColor" stroke="none" d="M14 2h3c.4 3 2 4.5 5 5v3c-2 0-3.5-.6-5-1.6V16a6 6 0 1 1-6-6v3.2a2.8 2.8 0 1 0 3 2.8z"/></svg></a></nav></main></body></html>`;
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
