import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function profiles(root) {
  const index = await readFile(join(root,'AGENTS.md'),'utf8');
  const files = (await readdir(join(root,'.agents'),{withFileTypes:true}))
    .filter(entry => entry.isFile() && entry.name.endsWith('.md')).map(entry => entry.name);
  const links = [...index.matchAll(/\[([^\]]+ Agent)\]\(\.agents\/([a-z-]+\.md)\)/g)];
  if (files.length !== 16 || links.length !== 16 || new Set(links.map(m => m[1])).size !== 16 ||
      new Set(links.map(m => m[2])).size !== 16 || !files.includes('master-orchestrator.md'))
    throw Error('Índice de perfiles incompleto o repetido');
  for (const [,name,file] of links) {
    if (!files.includes(file)) throw Error('Falta el perfil ' + file);
    const text = await readFile(join(root,'.agents',file),'utf8');
    const sections = file === 'master-orchestrator.md'
      ? ['Objetivo y límites','Procedimiento','Calidad, incidentes e informe']
      : ['Objetivo, herramientas y límites','Flujo y dependencias','Validación e informe'];
    const [title,...parts] = text.split(/^## /m);
    if (title.trim() !== '# ' + name || sections.some((section,i) =>
      !parts[i]?.startsWith(section + '\n') || !parts[i].slice(section.length).trim()))
      throw Error('Revisar contenido de ' + file);
  }
  return links.map(m => m[1]);
}
