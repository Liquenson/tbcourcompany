// Some Linux x64 machines without AVX2 crash before Astro can select its fallback.
// Scope the override to the Astro binary and leave other native modules untouched.
import { readFileSync } from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';

const linuxX64 = process.platform === 'linux' && process.arch === 'x64';
if (linuxX64 && !/\bavx2\b/.test(readFileSync('/proc/cpuinfo','utf8'))) {
  const local = createRequire(import.meta.url);
  const pkg = '@astrojs/compiler-binding-wasm32-wasi';
  const binding = '@astrojs/compiler-binding';
  const entry = pathToFileURL(local.resolve(binding)).href;
  const manifest = new URL('./node_modules/' + pkg + '/package.json', import.meta.url);
  let installed;
  try {
    installed = JSON.parse(readFileSync(manifest, 'utf8'));
  } catch {
    throw Error('Ejecuta npm run compat:install para instalar el compilador WASI de Astro.');
  }
  if (installed.name !== pkg || installed.version !== local(binding + '/package.json').version)
    throw Error('La versión WASI de Astro debe coincidir con la del compilador instalado.');
  const url = pathToFileURL(local.resolve(pkg)).href;
  registerHooks({
    resolve(id, context, next) {
      if (context.parentURL === entry && /^@astrojs\/compiler-binding-linux-x64-(gnu|musl)$/.test(id))
        return { url, shortCircuit: true };
      return next(id, context);
    },
  });
}
