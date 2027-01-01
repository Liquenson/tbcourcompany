import { operator, font } from './manage-http.mjs';
import { DatabaseSync } from 'node:sqlite';
import { constants, open, realpath, stat } from 'node:fs/promises';
import { timingSafeEqual } from 'node:crypto';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { state, json } from '../media/files.mjs';
import { classify, publicationPlan } from '../dam/catalog.mjs';

const base = join(state,'plug');
import { escape, copyrightCard, webDraft } from '../copyright/credits.mjs';
import { socialDraft } from '../social/planner.mjs';
export async function configuration(){
  const path = join(base,'config.json');
  if(await realpath(path)!==path || (await stat(base)).mode & 63 || (await stat(path)).mode & 63)
    throw Error('Private configuration required');
  const config = await json(path);
  if(typeof config.host!=='string'||typeof config.password!=='string'||config.password.length<24||!/^[-a-z0-9.]+\.ts\.net$/.test(config.host))
    throw Error('Invalid configuration');
  return config;
}

function records(){
  const db = new DatabaseSync(join(base,'catalog.db'),{readOnly:true});
  try {
    return db.prepare(`select f.name,f.sha as sha256,f.bytes,duplicate,visibility,rights as rightsState,m.state AS management,
      editorial,status as job,meta,brand,artist,instagram,token
      from files f join jobs using(sha) join attribution using(sha) join managed m on f.name=m.name and f.sha=m.sha
      where present and profile=720 order by f.name`).all().map(row=>({
        ...row, type:classify(row.name), status:'pending-review', meta:JSON.parse(row.meta)||{}
      }));
  } finally {db.close();}
}

async function stream(req,res,file){
  const path = join(base,file);
  if(await realpath(path)!==path) throw Error('link');
  const handle = await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try {
    const info = await handle.stat();
    if(!info.isFile()||info.nlink!==1) throw Error('file');
    const size = info.size;
    let start=0,end=size-1;
    res.setHeader('Accept-Ranges','bytes');
    if(req.headers.range){
      const m=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range);
      start=Number(m?.[1]);
      if(m?.[2]) end=Math.min(end,Number(m[2]));
      if(!m||start>end){
        res.writeHead(416,{'Content-Range':'bytes */'+size});
        return res.end();
      }
      res.statusCode=206;
      res.setHeader('Content-Range',`bytes ${start}-${end}/${size}`);
    }
    res.setHeader('Content-Type',file.endsWith('.mp4')?'video/mp4':'image/webp');
    res.setHeader('Content-Length',end-start+1);
    await pipeline(handle.createReadStream({start,end,autoClose:false}),res);
  } finally {await handle.close();}
}

export async function library(req,res,config){
  const auth=Buffer.from(req.headers.authorization||'');
  const expected=Buffer.from('Basic '+Buffer.from('tbc:'+config.password).toString('base64'));
  if((auth.length!==expected.length||!timingSafeEqual(auth,expected))&&!(await operator(req))){
    res.writeHead(401,{'WWW-Authenticate':'Basic realm="TBC privado"'});
    return res.end();
  }
  if(req.url.startsWith('/library/fonts/'))return font(req,res);
  if(await realpath(join(base,'catalog.db'))!==join(base,'catalog.db')) throw Error('link');
  const rows=records();
  const match=/^\/library\/([a-f0-9]{64})\.(thumb\.webp|photo\.webp|720\.mp4|marked\.webp|marked\.mp4)$/.exec(req.url);
  if(match){
    const row=rows.find(r=>r.sha256===match[1]&&!r.duplicate&&r.job==='done');
    if(row && /^[a-f0-9]{64}$/.test(row.token) && match[2]===(row.type==='video'?'marked.mp4':'marked.webp'))
      return stream(req,res,row.sha256+'.'+row.token+'.'+match[2]);
    if(row && ['thumb.webp',row.type==='video'?'720.mp4':'photo.webp'].includes(match[2]))
      return stream(req,res,match[1]+'.'+match[2]);
  }
  const center=req.url==='/library/copyright';
  if(!center&&!/^\/library(?:\?.*)?$/.test(req.url)){res.writeHead(404);return res.end();}
  const params=new URL(req.url,'http://localhost').searchParams;
  const query=params.get('q')||'';
  const options=(key,values)=>`<select aria-label="${key}" name="${key}"><option value="">${key}</option>${values.map(v=>`<option ${v===params.get(key)?'selected':''}>${v}</option>`).join('')}</select>`;
  const decisions=publicationPlan(rows,'web');
  const cards=rows.map((r,i)=>{
    if(center) return copyrightCard(r);
    const m=r.meta;
    const type=r.type==='video'?'Vídeo':'Fotografía';
    const status=r.management==='excluded'?'Excluido':r.duplicate?'Duplicado':r.job==='done'?'Preparado':r.job==='error'?'Error':'En proceso';
    if((params.get('Estado')&&params.get('Estado')!==status)||
       !r.name.toLowerCase().includes(query.toLowerCase()) ||
       (params.get('Tipo')&&params.get('Tipo')!==type) ||
       (params.get('Formato')&&params.get('Formato')!==m.shape)) return '';
    const url='/library/'+r.sha256;
    const image=`<img loading="lazy" src="${url}.thumb.webp" alt="${escape(r.name)}">`;
    const preview=r.type==='video'?`<video controls preload="none" poster="${url}.thumb.webp" src="${url}.720.mp4"></video>`:`<a href="${url}.photo.webp">${image}</a>`;
    const marked=r.token && !r.duplicate && r.job==='done'
      ? `<a href="${url}.marked.${r.type==='video'?'mp4':'webp'}">Abrir copia con marca</a>`:'';
    return `<article><figure>${r.duplicate?'Duplicado bloqueado':r.job==='done'?preview:status}
      ${webDraft(r)}</figure>${marked}
      <details><summary>Crédito de ${escape(r.artist)}</summary><pre>${escape(socialDraft(r))}</pre></details>
      ${r.management==='excluded'?'<strong>Excluido de publicación</strong>':''}<h2>${escape(r.name)}</h2>${escape(m.shape||'')} · ${escape(m.w||'?')} × ${escape(m.h||'?')}
      <p>${escape(m.FileType||type)} · ${(r.bytes/1e6).toFixed(1)} MB ${m.codec?escape(m.codec)+' · '+Number(m.duration).toFixed(1)+' s':''}</p>
      <details><summary>Derechos y revisión pendientes</summary>Privado · ${decisions[i].allowed?'Revisar permisos':'Publicación bloqueada'}<p>${r.sha256}</p></details></article>`;
  }).join('');
  res.setHeader('Content-Security-Policy',"default-src 'none'; img-src 'self'; media-src 'self'; font-src 'self'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  res.setHeader('Content-Type','text/html; charset=utf-8');
  res.end(`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Biblioteca privada · TBC</title>
  <style>@font-face{font-family:"DM Sans";src:url(/library/fonts/dm.woff2) format("woff2");font-weight:100 900;font-display:swap}@font-face{font-family:"Cormorant Garamond";src:url(/library/fonts/cormorant.woff2) format("woff2");font-weight:300 700;font-display:swap}h1{font:500 clamp(2.6rem,6vw,5.5rem)/1 "Cormorant Garamond",Georgia,serif;color:#F1EEE8;letter-spacing:-.04em}strong{color:#C79B7B}figure{margin:0}.credit{display:block;font-size:.88rem;color:#c5cfc9;padding:10px 0 14px}details{margin-top:12px}pre{white-space:pre-wrap;overflow-wrap:anywhere}dd{margin:4px 0 14px;color:#C9AA8B}body{background:#080808;color:#EEE9E1;font:16px "DM Sans",sans-serif;margin:4vw}a,summary{color:#C9AA8B}form{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:24px}input,button,select{background:#171411;border:1px solid #C79B7B;color:#F1EEE8;padding:12px;max-width:100%;font:inherit;border-radius:8px;min-height:44px}section{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,290px),1fr));gap:16px}article{background:#171411;padding:16px;border-radius:12px;overflow-wrap:anywhere}h2{font-size:1rem}img,video{width:100%;height:280px;object-fit:contain;background:#0B0A09}p{color:#AEB8C4}</style>
  <a href="/">← Control Center</a> · <a href="${center?'/library':'/library/copyright'}">${center?'Biblioteca privada':'Copyright Center'}</a>
  · <a href="/library/manage">Gestionar archivos</a> · <a href="/library/categories">CMS · Categorías</a>
  <h1>${center?'Copyright Center':'Biblioteca privada'} · ${rows.length}</h1>
  ${center?'<p>El crédito artístico no acredita titularidad ni concede permisos de uso.</p>':`<form><input aria-label="Buscar" placeholder="Buscar por nombre" name="q" value="${escape(query)}">${options('Tipo',['Fotografía','Vídeo'])}${options('Estado',['Preparado','En proceso','Error','Duplicado','Excluido'])}${options('Formato',['vertical','horizontal','cuadrado','panorámico'])}<button>Filtrar</button><a href="/library">Limpiar</a></form>`}
  <section>${cards||'Sin resultados'}</section></html>`);
}
