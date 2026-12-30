import { defineConfig } from 'astro/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  output: 'static',
  // Astro only receives the generated allowlist, never the legacy public directory.
  publicDir: fileURLToPath(new URL('./node_modules/.cache/tbc-safe-public/', import.meta.url)),
  vite: {
    server: {
      fs: {
        deny: ['.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml',
          '**/.git/**', '**/.tbc-media/**'],
      },
      watch: { ignored: ['**/.tbc-media/**'] },
    },
  },
});
