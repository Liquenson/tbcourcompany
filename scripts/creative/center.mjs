import { DatabaseSync } from 'node:sqlite';
import { createReadStream } from 'node:fs';
import { lstat, readFile, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { state } from '../media/files.mjs';

const root=join(state,'agents');
const studio=join(process.env.HOME,'Documentos','TBC_CREATIVE_STUDIO');
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const equal=(a,b)=>{const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);};

const modules=[
  {name:'Media Library · DAM',agents:[1,2,3,4,5,6,10],tools:['ExifTool','FFprobe','ImageMagick','Pillow'],route:'/library'},
  {name:'Photo Studio',agents:[6,7,9,10],tools:['RawTherapee','Darktable','ImageMagick','Pillow'],route:'/library?Tipo=Fotografía'},
  {name:'Video Studio',agents:[6,8,10],tools:['FFmpeg','FFprobe'],route:'/library?Tipo=Vídeo'},
  {name:'Audio Studio',agents:[8],tools:['FFmpeg','FFprobe']},
  {name:'Color Lab',agents:[7,8],tools:['FFmpeg','ImageMagick']},
  {name:'Effects Studio',agents:[7,8,13],tools:['FFmpeg','ImageMagick']},
  {name:'AI Studio',agents:[11],tools:['Ollama']},
  {name:'Copyright Center',agents:[12,14,15],tools:[],route:'/library/copyright'},
  {name:'Social Studio',agents:[16,18,19,20,21,22,23,24],tools:[]},
  {name:'Website Publishing',agents:[17],tools:[]},
  {name:'Licensing',agents:[15],tools:[]},
  {name:'Automation',agents:[1,25,26,27,28,29,30,31,32],tools:[]},
  {name:'Agent Center',agents:[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32],tools:[],route:'/agents'},
  {name:'Control Center',agents:[],tools:[],route:'/'},
];

async function safe(path){
  const info=await lstat(path);
  if(await realpath(path)!==path||!info.isFile()||info.nlink!==1||info.mode&0o077||info.uid!==process.getuid())throw Error('private state');
  return path;
}

function mode(rows,health){
  if(!health||health.beat<Date.now()/1000-45)return 'Sin señal del supervisor';
  if(health.pressure)return 'Pausado por '+health.pressure;
  if(rows.some(row=>row.mode==='pausado'))return 'Pausado por operador';
  if(rows.some(row=>row.mode==='detenido'))return 'Detenido por operador';
  if(rows.some(row=>row.pending>0))return 'En cola o ejecución';
  if(rows.length&&rows.every(row=>row.done>0))return 'Operativo · última ejecución verificada';
  return 'Disponible · pendiente de ejecución';
}

function render(rows,health,available,role,nonce){
  const byId=new Map(rows.map(row=>[row.id,row]));
  const modulesHtml=modules.map(module=>{
    const agents=module.agents.map(id=>byId.get(id)).filter(Boolean);
    const capability=agents.map(row=>row.capability).join(' · ')||'Panel privado local';
    const toolState=module.tools.map(tool=>`${tool}: ${available.has(tool)?'disponible':'no instalado'}`).join(' · ')||'No requiere herramienta multimedia externa';
    const stateLabel=agents.length?mode(agents,health):'Disponible';
    const done=agents.reduce((n,row)=>n+row.done,0),pending=agents.reduce((n,row)=>n+row.pending,0),failed=agents.reduce((n,row)=>n+row.failed,0);
    const title=module.route?`<a href="${escape(module.route)}">${escape(module.name)} · Abrir</a>`:escape(module.name);
    return `<article><small>${escape(stateLabel)}</small><h2>${title}</h2><p>${escape(capability)}</p><p class="muted">${escape(toolState)}</p><p>${done} ejecuciones completadas · ${pending} pendientes · ${failed} fallidas</p></article>`;
  }).join('');
  const agentHtml=rows.map(row=>`<tr><th scope="row">${String(row.id).padStart(2,'0')} · ${escape(row.name)}</th><td>${escape(row.mode==='activo'?'Activo':row.mode)}</td><td>${row.done}</td><td>${row.pending}</td><td>${row.failed}</td><td>${escape(row.summary||'—')}</td></tr>`).join('');
  const stats=JSON.parse(health?.resources||'{}');
  const css=`@font-face{font-family:DM Sans;src:url(/library/fonts/dm.woff2) format('woff2');font-display:swap}@font-face{font-family:Cormorant Garamond;src:url(/library/fonts/cormorant.woff2) format('woff2');font-display:swap}body{margin:0;background:#080808;color:#eee9e1;font:16px 'DM Sans',system-ui,sans-serif}main{max-width:1180px;margin:auto;padding:20px}.top{display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;border-bottom:1px solid #392e26;padding:16px 0 24px}a{color:#c9aa8b}h1,h2{font-family:'Cormorant Garamond',Georgia,serif;font-weight:400}h1{font-size:clamp(2.4rem,7vw,5.5rem);margin:.4em 0;color:#c9aa8b}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:12px}article,.panel{background:#171411;border:1px solid #392e26;border-radius:12px;padding:16px;min-width:0}article h2{margin:.5em 0;color:#eee9e1;font-size:1.35rem}p,small{overflow-wrap:anywhere}small,.muted{color:#aeb8c4}.badge{display:inline-block;border:1px solid #c79b7b;border-radius:20px;padding:6px 10px;color:#c9aa8b}dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px}dt{font-size:.8rem;color:#aeb8c4}dd{margin:4px 0;color:#eee9e1;font-variant-numeric:tabular-nums}.table-wrap{overflow:auto}table{width:100%;border-collapse:collapse;font-size:.88rem}th,td{text-align:left;vertical-align:top;padding:10px;border-bottom:1px solid #392e26;min-width:100px}th:first-child{min-width:180px}footer{margin-top:24px;color:#aeb8c4;font-size:.85rem}@media(max-width:600px){main{padding:14px}.top{align-items:flex-start}table{font-size:.78rem}th,td{padding:8px}}`;
  return `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#080808"><title>TBC Creative Studio · Control Center</title><style nonce="${nonce}">${css}</style><main><nav class="top"><a href="/">← TBC Control Center</a><a href="/creative/media">Revisión de edición privada</a><span class="badge">${escape(role)} · Solo lectura</span></nav><header><small>TBC OUR COMPANY · CREATIVE STUDIO V3</small><h1>Creative Studio</h1><p>Preparación privada no destructiva. Los archivos fuente quedan intactos; solo se mostrarán operaciones cuya herramienta local y evidencia estén disponibles.</p></header><section class="panel" aria-labelledby="resources"><h2 id="resources">Recursos y protecciones</h2><dl><div><dt>Supervisor</dt><dd>${health&&health.beat>Date.now()/1000-45?'Activo':'Sin señal'}</dd></div><div><dt>RAM disponible</dt><dd>${Number.isFinite(stats.ram)?stats.ram+' MiB':'—'}</dd></div><div><dt>Swap</dt><dd>${Number.isFinite(stats.swap)?stats.swap+' / '+(stats.total??'?')+' MiB':'—'}</dd></div><div><dt>PSI memoria (10 s)</dt><dd>${Number.isFinite(stats.psiMemSome)?stats.psiMemSome+'% some · '+(stats.psiMemFull??0)+'% full':'—'}</dd></div><div><dt>Intercambio reciente</dt><dd>${Number.isFinite(stats.swapInMiBs)?stats.swapInMiBs+' MiB/s in · '+(stats.swapOutMiBs??0)+' MiB/s out':'—'}</dd></div><div><dt>Disco libre</dt><dd>${Number.isFinite(stats.disk)?Math.round(stats.disk/1024)+' GiB':'—'}</dd></div><div><dt>Temperatura CPU</dt><dd>${Number.isFinite(stats.temp)?stats.temp+' °C':'No disponible'}</dd></div><div><dt>Política</dt><dd>Una tarea multimedia pesada</dd></div></dl><p>${health?.pressure?`La cola mantiene la presión de recursos: ${escape(health.pressure)}.`:'El supervisor no informa presión de recursos en esta muestra.'} La GPU y sus codificadores no se consideran verificados por figurar en la compilación de FFmpeg.</p></section><h2>Módulos</h2><section class="grid">${modulesHtml}</section><h2>Agentes coordinados · ${rows.length}</h2><div class="panel table-wrap"><table><thead><tr><th>Agente</th><th>Modo</th><th>Hechas</th><th>Pendientes</th><th>Fallidas</th><th>Último resultado</th></tr></thead><tbody>${agentHtml}</tbody></table></div><footer>Ollama: qwen2.5-coder:1.5b está instalado, pero no es un modelo visual. La inferencia visual avanzada no está habilitada. Credenciales sociales, publicación automática y cobros siguen fuera del alcance de esta vista de solo lectura.</footer></main></html>`;
}

async function mediaItems(){
  const result=new Map();
  for(const [defaultKind,file] of [['photo','raw-edit-manifest.json'],['video','video-edit-manifest.json']]){
    const path=join(studio,'Reports',file);
    try{
      await safe(path);
      const data=JSON.parse(await readFile(path,'utf8'));
      for(const [sha,item] of Object.entries(data.items||{})){
        if(!/^[a-f0-9]{64}$/.test(sha)||item.sourceSha256!==sha)continue;
        const kind=file==='video-edit-manifest.json'||item.videoCodec?'video':defaultKind;
        result.set(sha,{kind,sha,item});
      }
    }catch(error){if(error.code!=='ENOENT')throw error;}
  }
  return [...result.values()];
}

async function pendingMedia(items){
  const file=await safe(join(state,'plug','catalog.db'));
  const db=new DatabaseSync(file,{readOnly:true,timeout:2500});
  try{
    const finished=new Set(items.map(item=>item.sha));
    return db.prepare(`SELECT f.sha,f.bytes,j.status,
      CASE WHEN lower(f.name) LIKE '%.arw' THEN 'RAW' WHEN lower(f.name) LIKE '%.mp4' THEN 'Vídeo' ELSE 'Fotografía' END AS kind
      FROM files f JOIN jobs j USING(sha) LEFT JOIN managed m USING(name,sha)
      WHERE f.present=1 AND f.duplicate=0 AND j.profile=720
        AND coalesce(m.state,'active') IN ('active','excluded') AND j.status!='done'
      ORDER BY f.bytes`).all().filter(row=>!finished.has(row.sha));
  }finally{db.close();}
}

async function assetFile(sha,variant,items){
  const selected=items.find(entry=>entry.sha===sha);
  if(!selected)throw Object.assign(Error('asset missing'),{status:404});
  const fields=selected.kind==='photo'
    ?{edited:'editPath',darktable:'darktablePath',camera:'cameraReferencePath'}
    :{edited:'editPath',master:'masterPath',camera:'originalComparePath',graded:'editedComparePath'};
  const field=fields[variant];
  if(!field)throw Object.assign(Error('variant missing'),{status:404});
  const path=selected.item[field];
  if(typeof path!=='string')throw Object.assign(Error('variant unavailable'),{status:404});
  const stated=await lstat(path);
  if(stated.isSymbolicLink()||!stated.isFile())throw Object.assign(Error('unsafe asset'),{status:403});
  const rootPath=await realpath(studio),resolved=await realpath(path);
  if(!resolved.startsWith(rootPath+'/'))throw Object.assign(Error('private path'),{status:403});
  const info=await lstat(resolved);
  if(info.isSymbolicLink()||!info.isFile()||info.nlink!==1||info.mode&0o077||info.uid!==process.getuid())
    throw Object.assign(Error('unsafe asset'),{status:403});
  return {path:resolved,size:info.size};
}

async function serveAsset(req,res,sha,variant,items){
  try{
    const asset=await assetFile(sha,variant,items);
    const ext=asset.path.split('.').pop().toLowerCase();
    const types={webp:'image/webp',jpg:'image/jpeg',jpeg:'image/jpeg',mp4:'video/mp4',tif:'image/tiff'};
    const type=types[ext];if(!type)throw Object.assign(Error('type'),{status:415});
    const base={'Content-Type':type,'Accept-Ranges':'bytes','Cache-Control':'private, no-store',
      'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"};
    const range=req.headers.range;
    if(range&&ext==='mp4'){
      const match=/^bytes=(\d*)-(\d*)$/.exec(range);
      if(!match)throw Object.assign(Error('range'),{status:416});
      const start=match[1]?Number(match[1]):0,end=match[2]?Math.min(Number(match[2]),asset.size-1):asset.size-1;
      if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||start>=asset.size)
        throw Object.assign(Error('range'),{status:416});
      res.writeHead(206,{...base,'Content-Length':end-start+1,'Content-Range':`bytes ${start}-${end}/${asset.size}`});
      return createReadStream(asset.path,{start,end}).pipe(res);
    }
    res.writeHead(200,{...base,'Content-Length':asset.size});
    return createReadStream(asset.path).pipe(res);
  }catch(error){res.writeHead(error.status||404,{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end('Recurso privado no disponible.');}
}

function renderMedia(items,pending,role,nonce){
  const cards=items.map(({kind,sha,item})=>{
    const short=sha.slice(0,12),status=`Derechos ${item.rights||'pendiente'} · Editorial ${item.editorial||'pendiente'} · aprobación artística requerida`;
    if(kind==='photo')return `<article><h2>RAW · ${short}</h2><p>${escape(status)}</p><div class="compare"><figure><img loading="lazy" src="/creative/media/${sha}/camera" alt="Referencia JPEG de cámara, no es el revelado final"><figcaption>Referencia de cámara · JPEG incrustado</figcaption></figure><figure><img loading="lazy" src="/creative/media/${sha}/edited" alt="Revelado RAW privado"><figcaption>Revelado RawTherapee · ${item.width} × ${item.height} · TIFF máster 16 bits</figcaption></figure></div><details><summary>Comparar candidato Darktable</summary><img loading="lazy" src="/creative/media/${sha}/darktable" alt="Alternativa Darktable"> <p>Flujo RAW independiente; pendiente de selección humana.</p></details><p>QC técnico: ${escape((item.qc?.flags||[]).join(' · ')||'sin alertas automáticas')} · la revisión artística sigue pendiente.</p></article>`;
    return `<article><h2>Vídeo · ${short}</h2><p>${escape(status)} · ${escape(item.colorAction||'perfil de color no verificado')}</p><video controls playsinline preload="none" src="/creative/media/${sha}/edited" aria-label="Vídeo editado privado"></video><div class="compare"><figure><img loading="lazy" src="/creative/media/${sha}/camera" alt="Fotograma de referencia"><figcaption>Entrada · fotograma medio</figcaption></figure><figure><img loading="lazy" src="/creative/media/${sha}/graded" alt="Fotograma editado"><figcaption>Salida editada · fotograma medio</figcaption></figure></div><p>${item.width} × ${item.height} · ${Number(item.duration||0).toFixed(2)} s · estabilización y reducción de ruido pendientes de criterio visual.</p></article>`;
  }).join('');
  const css=`@font-face{font-family:DM Sans;src:url(/library/fonts/dm.woff2) format('woff2');font-display:swap}@font-face{font-family:Cormorant Garamond;src:url(/library/fonts/cormorant.woff2) format('woff2');font-display:swap}*{box-sizing:border-box}body{margin:0;background:#080808;color:#eee9e1;font:16px 'DM Sans',system-ui,sans-serif}main{max-width:1180px;margin:auto;padding:20px}a{color:#c9aa8b}h1,h2{font-family:'Cormorant Garamond',Georgia,serif;font-weight:400}h1{font-size:clamp(2.4rem,7vw,5rem);color:#c9aa8b}article{background:#171411;border:1px solid #392e26;border-radius:12px;padding:16px;margin:16px 0;overflow:hidden}.compare{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:12px}figure{margin:0}img,video{display:block;width:100%;height:auto;max-height:70vh;object-fit:contain;background:#0b0a09;border-radius:8px}figcaption,p{color:#aeb8c4;overflow-wrap:anywhere}summary{cursor:pointer;padding:14px 0}footer{padding:24px;color:#aeb8c4}@media(max-width:600px){main{padding:14px}article{padding:12px}.compare{grid-template-columns:1fr}video{max-height:50vh}}`;
  const waiting=pending.map(item=>`<li>${escape(item.kind)} · SHA ${item.sha.slice(0,12)} · ${Number(item.bytes).toLocaleString('es-ES')} bytes · ${item.status==='error'?'Cuarentena técnica':item.status==='running'?'Procesando':'En cola'} · derechos y editorial pendientes</li>`).join('');
  return `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#080808"><title>TBC Creative Studio · revisión privada</title><style nonce="${nonce}">${css}</style><main><nav><a href="/creative">← Creative Studio</a> · <span>${escape(role)} · solo lectura</span></nav><header><small>TBC OUR COMPANY · CREATIVE STUDIO</small><h1>Revisión de edición</h1><p>${items.length} derivados privados listos para revisión · ${pending.length} archivos en cola o cuarentena · ninguna obra se publica desde esta vista.</p></header>${waiting?`<section class="panel"><h2>Procesamiento pendiente</h2><ul>${waiting}</ul></section>`:''}${cards||'<p>Sin ediciones finalizadas todavía.</p>'}<footer>Los controles técnicos automáticos no certifican calidad artística. Las obras mantienen derechos y aprobación editorial pendientes. El JPEG incrustado solo se muestra como referencia de cámara; el máster se revela desde ARW.</footer></main></html>`;
}

export async function creativeCenter(req,res,config){
  const pathname=new URL(req.url,'http://127.0.0.1').pathname;
  if(!['/creative','/creative/','/creative/media','/creative/media/'].includes(pathname)&&!pathname.startsWith('/creative/media/'))return res.writeHead(404).end();
  const file=await safe(join(root,'operator.json'));
  const user=JSON.parse(await readFile(file,'utf8'));
  const header=req.headers.authorization||'';
  const valid=(name,password)=>equal(header,'Basic '+Buffer.from(name+':'+password).toString('base64'));
  const admin=user.user==='operator'&&typeof user.password==='string'&&valid(user.user,user.password);
  const reader=typeof config.password==='string'&&valid('tbc',config.password);
  if(!admin&&!reader){res.setHeader('WWW-Authenticate','Basic realm="TBC Creative Studio privado"');res.writeHead(401);return res.end('Autenticación requerida.');}
  if(req.method!=='GET'){res.writeHead(405,{'Allow':'GET'});return res.end('Solo lectura.');}
  if(pathname.startsWith('/creative/media/')){
    const match=/^\/creative\/media\/([a-f0-9]{64})\/(edited|darktable|camera|master|graded)$/.exec(pathname);
    if(!match)return res.writeHead(404).end();
    return serveAsset(req,res,match[1],match[2],await mediaItems());
  }
  if(pathname==='/creative/media'||pathname==='/creative/media/'){
    const nonce=randomBytes(18).toString('base64');
    const items=await mediaItems();
    const html=renderMedia(items,await pendingMedia(items),admin?'operator':'tbc',nonce);
    res.setHeader('Content-Security-Policy',`default-src 'self'; style-src 'nonce-${nonce}'; img-src 'self'; media-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`);
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Type','text/html; charset=utf-8');res.writeHead(200);return res.end(html);
  }
  const dbPath=await safe(join(root,'queue.db'));
  const db=new DatabaseSync(dbPath,{readOnly:true,timeout:2500});
  try{
    const rows=db.prepare(`SELECT a.id,a.name,a.capability,a.mode,
      count(*) FILTER(WHERE t.state='done') AS done,
      count(*) FILTER(WHERE t.state='failed') AS failed,
      count(*) FILTER(WHERE t.state IN ('queued','running')) AS pending,
      (SELECT summary FROM tasks x WHERE x.agent=a.id AND x.ended IS NOT NULL ORDER BY x.id DESC LIMIT 1) AS summary
      FROM agents a LEFT JOIN tasks t ON t.agent=a.id GROUP BY a.id ORDER BY a.id`).all();
    const health=db.prepare('SELECT beat,resources,pressure FROM health WHERE id=1').get();
    const available=new Set();
    for(const [name,path] of [['ExifTool','/usr/bin/exiftool'],['FFprobe','/usr/bin/ffprobe'],['FFmpeg','/usr/bin/ffmpeg'],['ImageMagick','/usr/bin/convert'],['RawTherapee','/usr/bin/rawtherapee-cli'],['Darktable','/usr/bin/darktable-cli'],['Ollama','/usr/local/bin/ollama']]){
      try{if((await lstat(path)).isFile())available.add(name);}catch{}
    }
    const pillow=spawnSync('/usr/bin/python3',['-c','import PIL'],{encoding:'utf8',timeout:1500,stdio:'ignore'});
    if(pillow.status===0)available.add('Pillow');
    const role=admin?'operator':'tbc';
    const nonce=randomBytes(18).toString('base64');
    const html=render(rows,health,available,role,nonce);
    res.setHeader('Content-Security-Policy',`default-src 'none'; style-src 'nonce-${nonce}'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`);
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Type','text/html; charset=utf-8');res.writeHead(200);return res.end(html);
  }finally{db.close();}
}
