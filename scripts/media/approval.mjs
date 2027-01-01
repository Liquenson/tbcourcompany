import { validateCatalog } from './pages-check.mjs';

export function approved(prepared, decisions, report) {
  if (!Array.isArray(decisions) || !decisions.length || decisions.length > 5000)
    throw Error('Se requieren aprobaciones explícitas');
  const ids = new Set();
  const replaced = new Set();
  const items = decisions.map(decision => {
    if (!decision || typeof decision !== 'object' || Array.isArray(decision) ||
        Object.keys(decision).some(key => !['id','title','src','thumb','replaces','featured'].includes(key)))
      throw Error('Campos de aprobación no admitidos');
    const { id, title, src, thumb, replaces, featured } = decision;
    const item = prepared.items.find(i => i.id === id);
    // RAW no se publica desde el original. Solo admite su derivado privado ya
    // preparado y revisado, manteniendo el SHA del original como referencia DAM.
    const original = report.originals.find(f => f.id === id &&
      (!f.skip || f.skip === 'raw') && !f.duplicate);
    if (!original || !item || (featured !== undefined && (typeof featured !== 'boolean' || (featured && original.type !== 'photo'))) ||
        !/^[a-f0-9]{64}$/.test(id) || ids.has(id) ||
        item.type !== original.type || item.orientation !== original.orientation || item.src !== src || item.thumb !== thumb ||
        !/^objects\/[a-f0-9]{64}\.webp$/.test(thumb) ||
        !/^objects\/[a-f0-9]{64}\.(webp|mp4)$/.test(src) ||
        !src.endsWith(original.type === 'video' ? '.mp4' : '.webp') ||
        typeof title !== 'string' || !title.trim() || title.length > 256)
      throw Error('Aprobación inválida o caducada');
    if (replaces !== undefined) {
      if (!report.published.some(p => p.section === original.section &&
          '/galeria/' + p.path.split('/').map(encodeURIComponent).join('/') === replaces) ||
          replaced.has(replaces)) throw Error('Sustitución inválida');
      replaced.add(replaces);
    }
    ids.add(id);
    return { id: src.slice(8, 72), title: title.trim(), type: original.type, orientation: original.orientation,
      width:item.width, height:item.height, src, thumb, replaces,
      ...(featured === true ? { featured:true } : {}) };
  });
  if (new Set(items.map(i => i.id)).size !== items.length) throw Error('Derivados duplicados');
  const catalog = { version: 1, items };
  validateCatalog(catalog);
  return catalog;
}

export function requireContinuity(previous, catalog) {
  const next = new Map(catalog.items.map(item => [item.id, item]));
  for (const old of previous.items) {
    const item = next.get(old.id);
    if (!item || item.replaces !== old.replaces || item.src !== old.src || item.type !== old.type ||
        item.orientation !== old.orientation) throw Error('Retirada o reasignación bloqueada');
  }
}
