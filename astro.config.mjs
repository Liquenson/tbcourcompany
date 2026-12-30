import { defineConfig } from 'astro/config';
import { mkdir, writeFile, cp, rm, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const comingSoon = process.env.TBC_COMING_SOON !== '0';
const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#080808"><title>TBC Our Company | Próximamente</title><link rel="icon" href="/favicon.svg"><style>*{box-sizing:border-box}body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;background:#080808;color:#fff;font-family:system-ui,sans-serif;text-align:center;padding:24px}main{width:100%;max-width:640px}img{display:block;width:clamp(120px,40vw,260px);height:auto;margin:0 auto 32px}h1{font-size:clamp(1rem,3vw,1.4rem);font-weight:500;letter-spacing:.24em;margin:0}a.instagram{display:inline-flex;margin-top:30px;color:inherit;padding:12px;border-radius:8px}a.instagram:focus-visible{outline:2px solid #fff;outline-offset:4px}</style></head><body><main><img src="/images/tbc-logo.svg" alt="TBC OUR COMPANY"><h1>PRÓXIMAMENTE</h1><a class="instagram" href="https://www.instagram.com/tbcourcompany/" aria-label="Instagram de TBC OUR COMPANY" target="_blank" rel="noopener noreferrer"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="0.8" fill="currentColor" stroke="none"/></svg></a></main></body></html>`;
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
