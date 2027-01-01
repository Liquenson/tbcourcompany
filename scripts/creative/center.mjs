import { DatabaseSync } from 'node:sqlite';
import { createReadStream } from 'node:fs';
import { lstat, readFile, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { state } from '../media/files.mjs';

const root=join(state,'agents');
const studio=join(process.env.HOME,'Documentos','TBC_CREATIVE_STUDIO');
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const equal=(a,b)=>{const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);};
let reviewBusy=false;
let lastReviewDenial=0;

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

async function loadWatermarkProfile(){
  const path=join(process.cwd(),'scripts','plug','watermark-policy.json');
  const info=await lstat(path);
  if(info.isSymbolicLink()||!info.isFile()||info.nlink!==1||info.uid!==process.getuid())throw Error('watermark policy');
  const data=JSON.parse(await readFile(path,'utf8'));
  if(data.profileId!=='tbc-watermark-v2'||data.text!=='© TBC Our Company'||data.font?.family!=='Inter'||
      data.font?.style!=='Light'||data.font?.weight!==300||data.opacity!==0.65)throw Error('watermark policy');
  return data;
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

function render(rows,health,available,role,nonce,watermark){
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
  return `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#080808"><title>TBC Creative Studio · Control Center</title><style nonce="${nonce}">${css}</style><main><nav class="top"><a href="/">← TBC Control Center</a><a href="/creative/media">Revisión de edición privada</a><span class="badge">${escape(role)} · Solo lectura</span></nav><header><small>TBC OUR COMPANY · CREATIVE STUDIO V3</small><h1>Creative Studio</h1><p>Preparación privada no destructiva. Los archivos fuente quedan intactos; solo se mostrarán operaciones cuya herramienta local y evidencia estén disponibles.</p></header><section class="panel" aria-labelledby="watermark"><h2 id="watermark">Marca de agua oficial · ${escape(watermark.profileId)}</h2><p>“${escape(watermark.text)}” · ${escape(watermark.font.family)} ${escape(watermark.font.style)} · peso ${watermark.font.weight} · ${Math.round(watermark.opacity*100)} % · esquina inferior derecha.</p><p role="status">${watermark.enabled?'Lista para generar':'Bloqueada'} · ${escape(watermark.blockedReason)}. No se aplica una fuente de sustitución.</p></section><section class="panel" aria-labelledby="resources"><h2 id="resources">Recursos y protecciones</h2><dl><div><dt>Supervisor</dt><dd>${health&&health.beat>Date.now()/1000-45?'Activo':'Sin señal'}</dd></div><div><dt>RAM disponible</dt><dd>${Number.isFinite(stats.ram)?stats.ram+' MiB':'—'}</dd></div><div><dt>Swap</dt><dd>${Number.isFinite(stats.swap)?stats.swap+' / '+(stats.total??'?')+' MiB':'—'}</dd></div><div><dt>PSI memoria (10 s)</dt><dd>${Number.isFinite(stats.psiMemSome)?stats.psiMemSome+'% some · '+(stats.psiMemFull??0)+'% full':'—'}</dd></div><div><dt>Intercambio reciente</dt><dd>${Number.isFinite(stats.swapInMiBs)?stats.swapInMiBs+' MiB/s in · '+(stats.swapOutMiBs??0)+' MiB/s out':'—'}</dd></div><div><dt>Disco libre</dt><dd>${Number.isFinite(stats.disk)?Math.round(stats.disk/1024)+' GiB':'—'}</dd></div><div><dt>Temperatura CPU</dt><dd>${Number.isFinite(stats.temp)?stats.temp+' °C':'No disponible'}</dd></div><div><dt>Política</dt><dd>Una tarea multimedia pesada</dd></div></dl><p>${health?.pressure?`La cola mantiene la presión de recursos: ${escape(health.pressure)}.`:'El supervisor no informa presión de recursos en esta muestra.'} La GPU y sus codificadores no se consideran verificados por figurar en la compilación de FFmpeg.</p></section><h2>Módulos</h2><section class="grid">${modulesHtml}</section><h2>Agentes coordinados · ${rows.length}</h2><div class="panel table-wrap"><table><thead><tr><th>Agente</th><th>Modo</th><th>Hechas</th><th>Pendientes</th><th>Fallidas</th><th>Último resultado</th></tr></thead><tbody>${agentHtml}</tbody></table></div><footer>Ollama: qwen2.5-coder:1.5b está instalado, pero no es un modelo visual. La inferencia visual avanzada no está habilitada. Credenciales sociales, publicación automática y cobros siguen fuera del alcance de esta vista de solo lectura.</footer></main></html>`;
}

async function mediaItems(){
  const result=new Map();
  const ownerFile=await safe(join(state,'plug','owner-authorization.json'));
  const owner=JSON.parse(await readFile(ownerFile,'utf8'));
  const retired=new Set(Array.isArray(owner.retiredSourceSha256s)?owner.retiredSourceSha256s:[]);
  const catalogFile=await safe(join(state,'plug','catalog.db'));
  const catalogDb=new DatabaseSync(catalogFile,{readOnly:true,timeout:2500});
  let present;
  try{present=new Set(catalogDb.prepare('SELECT sha FROM files WHERE present=1').all().map(row=>row.sha));}
  finally{catalogDb.close();}
  const categoryFile=await safe(join(state,'plug','categories.json'));
  const categoryConfig=JSON.parse(await readFile(categoryFile,'utf8'));
  const categoryRows=Array.isArray(categoryConfig.categories)?categoryConfig.categories:[];
  let marks={};
  let officialMarks={};
  let looks={};
  let cinetone={};
  try{
    const path=join(studio,'Reports','watermarked-manifest.json');
    await safe(path);
    const data=JSON.parse(await readFile(path,'utf8'));
    if(data.schema===1&&data.credit==='© TBC Our Company · @cheosmoke'&&data.items&&typeof data.items==='object')marks=data.items;
  }catch(error){if(error.code!=='ENOENT')throw error;}
  try{
    const path=join(studio,'Reports','watermarked-manifest-v2.json');
    await safe(path);
    const data=JSON.parse(await readFile(path,'utf8'));
    if(data.schema===2&&data.profileId==='tbc-watermark-v2'&&data.text==='© TBC Our Company'&&
        data.items&&typeof data.items==='object')officialMarks=data.items;
  }catch(error){if(error.code!=='ENOENT')throw error;}
  try{
    const path=join(studio,'Reports','s-cinetone-manifest.json');
    await safe(path);
    const data=JSON.parse(await readFile(path,'utf8'));
    if(data.schema===1&&data.officialSonyProfile===false&&data.items&&typeof data.items==='object')cinetone=data.items;
  }catch(error){if(error.code!=='ENOENT')throw error;}
  try{
    const path=join(studio,'Reports','sony-creative-look-manifest-v2.json');
    await safe(path);
    const data=JSON.parse(await readFile(path,'utf8'));
    if(data.schema===1&&data.officialSonyProfiles===false&&data.items&&typeof data.items==='object')looks=data.items;
  }catch(error){if(error.code!=='ENOENT')throw error;}
  for(const [defaultKind,file] of [['photo','raw-edit-manifest.json'],['video','video-edit-manifest.json']]){
    const path=join(studio,'Reports',file);
    try{
      await safe(path);
      const data=JSON.parse(await readFile(path,'utf8'));
      for(const [sha,item] of Object.entries(data.items||{})){
        if(!/^[a-f0-9]{64}$/.test(sha)||item.sourceSha256!==sha||retired.has(sha)||!present.has(sha))continue;
        const relative=typeof item.sourceRelativeName==='string'?item.sourceRelativeName:'';
        const category=categoryRows.filter(row=>row.enabled&&typeof row.folder==='string'&&
          (relative===row.folder||relative.startsWith(row.folder+'/'))).sort((a,b)=>b.folder.length-a.folder.length)[0];
        const categoryLabels=[];let current=category;
        while(current){categoryLabels.push(current.label);current=categoryRows.find(row=>row.id===current.parentId);}
        item.categoryId=category?.id??null;item.categoryLabels=categoryLabels.reverse();
        const kind=file==='video-edit-manifest.json'||item.videoCodec?'video':defaultKind;
        const cine=cinetone[sha];
        if(kind==='video'&&cine?.sourceSha256===sha&&cine.sourceMasterSha256===item.masterSha256&&
            cine.private===true&&cine.published===false&&/^[a-f0-9]{64}$/.test(cine.outputSha256||'')&&
            typeof cine.path==='string')item.sCinetonePath=cine.path;
        const look=looks[sha];
        if(kind==='photo'&&look?.masterSha256===item.masterSha256&&look.baseSha256===item.editSha256&&look.profiles&&typeof look.profiles==='object'){
          item.sonyLookPaths={};
          for(const code of ['ST','PT','NT','VV','VV2','FL','IN','SH','BW','SE']){
            const profile=look.profiles[code];
            if(profile?.masterSha256===item.masterSha256&&profile.baseSha256===item.editSha256&&profile.approximation===true&&
                /^[a-f0-9]{64}$/.test(profile.sha256||'')&&typeof profile.path==='string')
              item.sonyLookPaths[code]=profile.path;
          }
        }
        for(const [variant,key] of [['natural',`${sha}:natural`],['signature',`${sha}:signature`]]){
          const mark=marks[key];
          if(mark?.sha===sha&&mark.variant===variant&&mark.state==='verified-private-candidate'&&
              mark.reviewRequired===true&&mark.published===false&&/^[a-f0-9]{64}$/.test(mark.outputSha256||'')&&
              typeof mark.outputPath==='string'){
            item[variant==='natural'?'watermarkedNaturalPath':'watermarkedSignaturePath']=mark.outputPath;
            item[variant==='natural'?'watermarkedNaturalSha256':'watermarkedSignatureSha256']=mark.outputSha256;
          }
        }
        for(const [variant,key] of [['natural',`${sha}:natural`],['signature',`${sha}:signature`],
                                    ['sony-ST',`${sha}:sony-ST`],['scinetone',`${sha}:scinetone`]]){
          const mark=officialMarks[key];
          if(mark?.sha===sha&&mark.variant===variant&&mark.profileId==='tbc-watermark-v2'&&
              mark.text==='© TBC Our Company'&&mark.state==='verified-private-candidate'&&
              mark.published===false&&/^[a-f0-9]{64}$/.test(mark.fontSha256||'')&&
              /^[a-f0-9]{64}$/.test(mark.outputSha256||'')&&typeof mark.outputPath==='string')
            item.watermarkedOfficialPath=mark.outputPath;
        }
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
    ?{edited:'editPath',darktable:'darktablePath',camera:'cameraReferencePath',signature:'signaturePath',
       'marked-official':'watermarkedOfficialPath',
       'marked-natural':'watermarkedNaturalPath','marked-signature':'watermarkedSignaturePath'}
    :{edited:'editPath',master:'masterPath',camera:'originalComparePath',graded:'editedComparePath',signature:'signaturePath',
       'marked-official':'watermarkedOfficialPath',
       scinetone:'sCinetonePath',
       'marked-natural':'watermarkedNaturalPath','marked-signature':'watermarkedSignaturePath'};
  const sony=/^sony-(ST|PT|NT|VV2|VV|FL|IN|SH|BW|SE)$/.exec(variant);
  const field=sony?null:fields[variant];
  if(!field&&!sony)throw Object.assign(Error('variant missing'),{status:404});
  const path=sony?selected.item.sonyLookPaths?.[sony[1]]:selected.item[field];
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

async function reviewStates(items){
  const file=await safe(join(state,'plug','catalog.db'));
  const db=new DatabaseSync(file,{readOnly:true,timeout:2500});
  try{
    const rows=db.prepare('SELECT sha,rights,editorial,visibility,duplicate FROM files WHERE present=1').all();
    return new Map(rows.filter(r=>items.some(item=>item.sha===r.sha)).map(r=>[r.sha,r]));
  }finally{db.close();}
}

const reviewSign=(key,value)=>createHmac('sha256',key).update('creative-review/'+value).digest('hex');
function reviewToken(key){
  const value=`${Math.floor(Date.now()/1000)+900}.${randomBytes(16).toString('hex')}`;
  return `${value}.${reviewSign(key,value)}`;
}
function validReviewToken(value,key){
  if(typeof value!=='string')return false;
  const parts=value.split('.');
  return parts.length===3&&/^\d+$/.test(parts[0])&&Number(parts[0])>=Math.floor(Date.now()/1000)&&
    Number(parts[0])<=Math.floor(Date.now()/1000)+900&&/^[a-f0-9]{32}$/.test(parts[1])&&
    /^[a-f0-9]{64}$/.test(parts[2])&&equal(parts[2],reviewSign(key,parts.slice(0,2).join('.')));
}
const jsonReply=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));};
function auditReviewDenial(reason){
  if(Date.now()-lastReviewDenial<1000)return;
  lastReviewDenial=Date.now();
  try{
    const db=new DatabaseSync(join(root,'queue.db'),{timeout:1000});
    db.prepare("INSERT INTO events(actor,action,target,result) VALUES('operator','revisión editorial','creative-center',?)").run(reason);
    db.close();
  }catch{console.warn('TBC Creative Studio: denied editorial request could not be audited.');}
}

async function dispatchReview(request){
  return await new Promise((resolve,reject)=>{
    const child=spawn('/usr/bin/python3',['-B','scripts/creative/review.py'],{
      cwd:join(state,'..'),stdio:['pipe','pipe','ignore'],timeout:60000,
      env:{HOME:process.env.HOME,LANG:'C.UTF-8',PATH:'/usr/bin:/bin'}
    });
    let output='';
    child.stdout.on('data',part=>{output+=part;if(output.length>8192)child.kill('SIGKILL');});
    child.once('error',reject);
    child.once('close',code=>{
      try{const parsed=JSON.parse(output);if(code===0&&parsed.ok)resolve(parsed);else reject(Error('review rejected'));}
      catch(error){reject(error);}
    });
    child.stdin.end(JSON.stringify(request));
  });
}

async function postReview(req,res,user,config,port){
  const origin=req.headers.host===config.host?'https://'+config.host:'http://127.0.0.1:'+port;
  const length=req.headers['content-length'];
  if(req.headers.origin!==origin||
     (req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin')||
     !/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers['content-type']||'')||
     !/^\d{1,5}$/.test(length||'')||Number(length)>32768){
    auditReviewDenial('origen, tipo o tamaño rechazado');
    return jsonReply(res,403,{ok:false,message:'Origen, tipo o tamaño de solicitud no válido.'});
  }
  let body='';
  try{for await(const part of req){body+=part;if(Buffer.byteLength(body)>32768)return jsonReply(res,413,{ok:false,message:'Solicitud demasiado grande.'});}}
  catch{auditReviewDenial('cuerpo incompleto');return jsonReply(res,400,{ok:false,message:'Solicitud incompleta.'});}
  let data;
  try{data=JSON.parse(body);}catch{auditReviewDenial('JSON inválido');return jsonReply(res,400,{ok:false,message:'Solicitud inválida.'});}
  if(!data||Object.keys(data).sort().join(',')!=='csrf,decision,items'||!validReviewToken(data.csrf,user.csrf)||
      !['approved','pending'].includes(data.decision)||!Array.isArray(data.items)||data.items.length<1||data.items.length>30||reviewBusy){
    auditReviewDenial('CSRF, decisión o selección rechazada');
    return jsonReply(res,403,{ok:false,message:'Revisión no autorizada. Recarga la página.'});
  }
  reviewBusy=true;
  try{return jsonReply(res,200,await dispatchReview({decision:data.decision,items:data.items}));}
  catch{return jsonReply(res,409,{ok:false,message:'No se guardó la revisión. Comprueba el estado y vuelve a intentarlo.'});}
  finally{reviewBusy=false;}
}

function renderMedia(items,pending,role,nonce,csrf,states,watermark){
  const admin=role==='operator';
  const credit='<a class="credit" href="https://www.instagram.com/cheosmoke/" target="_blank" rel="noopener noreferrer">© TBC Our Company · @cheosmoke</a>';
  const cards=items.map(({kind,sha,item})=>{
    const short=sha.slice(0,12),state=states.get(sha)||{},editorial=state.editorial||'pending',rights=state.rights||item.rights||'pending';
    const category=item.categoryLabels?.length?` · Categoría ${item.categoryLabels.map(escape).join(' / ')}`:' · Sin categoría asignada';
    const status=`Derechos ${rights} · Editorial ${editorial} · privacidad ${state.visibility||'private'}${category}`;
    const options=kind==='photo'?['sony-ST','sony-PT','sony-NT','sony-VV','sony-VV2','sony-FL','sony-IN','sony-SH','sony-BW','sony-SE','natural','darktable','signature']:
      (item.sCinetonePath?['natural','scinetone','signature']:['natural','signature']);
    const lookNames={'sony-ST':'ST · Standard','sony-PT':'PT · Portrait','sony-NT':'NT · Neutral','sony-VV':'VV · Vivid','sony-VV2':'VV2 · Vivid 2','sony-FL':'FL · Film','sony-IN':'IN · Instant','sony-SH':'SH · Soft Highkey','sony-BW':'BW · Black & White','sony-SE':'SE · Sepia'};
    const selector=admin?`<label class="pick">Versión evaluada<select class="variant" aria-label="Versión que se propone para ${short}">${options.filter(v=>!v.startsWith('sony-')||item.sonyLookPaths?.[v.slice(5)]).map(v=>`<option value="${v}"${v==='sony-ST'?' selected':''}>${lookNames[v]|| (v==='natural'?'RawTherapee · Natural Professional':v==='scinetone'?'Sony S-Cinetone · aproximación externa':v==='darktable'?'Darktable · alternativa':"Cheo Smoke Signature Look · candidata")}</option>`).join('')}</select></label>`:'';
    const check=admin?`<label class="select"><input type="checkbox" class="choose" value="${sha}" data-bytes="${Number(item.sourceBytes)||0}"> Incluir en lote</label>`:'';
    const actions=admin?`<div class="actions"><button type="button" data-one="approved" data-sha="${sha}">Aprobar editorialmente</button><button type="button" class="quiet" data-one="pending" data-sha="${sha}">Devolver a revisión</button></div>`:'';
  const proof=(variant,label,alt)=>`<figure class="preview"><img loading="lazy" src="/creative/media/${sha}/${variant}" alt="${escape(alt)}"><figcaption>${escape(label)}</figcaption></figure>`;
    if(kind==='photo')return `<article data-card="${sha}" data-bytes="${Number(item.sourceBytes)||0}"><header class="cardhead"><h2>Fotografía · ${short}</h2>${check}</header><p class="status">${escape(status)}</p><div class="compare">${proof('camera','Referencia JPEG de cámara (no es el revelado final)','Referencia JPEG de cámara orientada para comparación')}${proof('edited',`Natural Professional · RawTherapee · ${item.width} × ${item.height} · TIFF 16 bits`,'Revelado RAW Natural Professional')}${proof('darktable','Interpretación alternativa Darktable','Alternativa de revelado Darktable')}${item.sonyLookPaths?.ST?`<figure class="preview"><img class="sony-preview" loading="lazy" src="/creative/media/${sha}/sony-ST" alt="Sony Creative Look ST Standard, aproximación externa"><figcaption>ST · Standard · aproximación externa de software, no perfil Sony oficial</figcaption></figure>`:''}${item.signaturePath?proof('signature','Cheo Smoke Signature Look · candidata v0.1','Alternativa Cheo Smoke Signature Look'):''}${item.watermarkedOfficialPath?proof('marked-official','© TBC Our Company · perfil oficial verificado','Fotografía con watermark oficial nuevo'):''}${item.watermarkedNaturalPath?proof('marked-natural','Watermark anterior · derivado privado conservado','Derivado privado con watermark anterior'):''}${item.watermarkedSignaturePath?proof('marked-signature','Watermark anterior · derivado privado conservado','Derivado privado con watermark anterior'):''}</div><p>Watermark oficial: ${escape(watermark.text)} · ${escape(watermark.enabled?'lista':'bloqueada; '+(watermark.blockedReason||'consulta la política de fuente'))}. QC técnico: ${escape((item.qc?.flags||[]).join(' · ')||'sin alertas automáticas')} · el resultado artístico requiere decisión humana. ${credit}</p>${selector}${admin?`<label class="note">Nota editorial (opcional)<textarea class="review-note" maxlength="500" rows="2"></textarea></label>`:''}${actions}</article>`;
    return `<article data-card="${sha}" data-bytes="${Number(item.sourceBytes)||0}"><header class="cardhead"><h2>Vídeo · ${short}</h2>${check}</header><p class="status">${escape(status)} · ${escape(item.colorAction||'perfil de color no verificado')}</p><div class="compare"><figure class="preview"><video controls playsinline webkit-playsinline preload="none" src="/creative/media/${sha}/edited" aria-label="Máster editado privado"></video><figcaption>Máster editado · ${item.width} × ${item.height} · ${Number(item.duration||0).toFixed(2)} s</figcaption></figure>${proof('camera','Fotograma fuente','Fotograma de referencia')}${proof('graded','Grado técnico actual','Fotograma de la versión editada')}${item.sCinetonePath?`<figure class="preview"><video controls playsinline webkit-playsinline preload="none" src="/creative/media/${sha}/scinetone" aria-label="Sony S-Cinetone, aproximación externa privada"></video><figcaption>S-Cinetone · aproximación externa; entrada y salida Rec.709</figcaption></figure>`:''}${item.signaturePath?`<figure class="preview"><video controls playsinline webkit-playsinline preload="none" src="/creative/media/${sha}/signature" aria-label="Cheo Smoke Signature Look candidato"></video><figcaption>Cheo Smoke Signature Look · candidata v0.1</figcaption></figure>`:''}${item.watermarkedOfficialPath?`<figure class="preview"><video controls playsinline webkit-playsinline preload="none" src="/creative/media/${sha}/marked-official" aria-label="Vídeo privado con watermark oficial"></video><figcaption>© TBC Our Company · perfil oficial verificado</figcaption></figure>`:''}${item.watermarkedNaturalPath?`<figure class="preview"><video controls playsinline webkit-playsinline preload="none" src="/creative/media/${sha}/marked-natural" aria-label="Vídeo privado con watermark anterior"></video><figcaption>Watermark anterior · derivado privado conservado</figcaption></figure>`:''}${item.watermarkedSignaturePath?`<figure class="preview"><video controls playsinline webkit-playsinline preload="none" src="/creative/media/${sha}/marked-signature" aria-label="Vídeo privado con watermark anterior"></video><figcaption>Watermark anterior · derivado privado conservado</figcaption></figure>`:''}</div><p>Watermark oficial: ${escape(watermark.text)} · ${escape(watermark.enabled?'lista':'bloqueada; '+(watermark.blockedReason||'consulta la política de fuente'))}. Estabilización y reducción de ruido no aplicadas sin justificación visual. ${credit}</p>${selector}${admin?`<label class="note">Nota editorial (opcional)<textarea class="review-note" maxlength="500" rows="2"></textarea></label>`:''}${actions}</article>`;
  }).join('');
  const css=`@font-face{font-family:DM Sans;src:url(/library/fonts/dm.woff2) format('woff2');font-display:swap}@font-face{font-family:Cormorant Garamond;src:url(/library/fonts/cormorant.woff2) format('woff2');font-display:swap}*{box-sizing:border-box}body{color-scheme:dark;-webkit-text-size-adjust:100%;margin:0;background:#080808;color:#eee9e1;font:16px 'DM Sans',system-ui,sans-serif}main{max-width:1180px;margin:auto;padding:20px}a{color:#c9aa8b}h1,h2{font-family:'Cormorant Garamond',Georgia,serif;font-weight:400}h1{font-size:clamp(2.4rem,7vw,5rem);color:#c9aa8b}.toolbar{position:sticky;z-index:4;top:env(safe-area-inset-top,0px);background:#0b0a09;border:1px solid #503c2f;padding:12px;border-radius:12px;display:flex;align-items:center;gap:12px;flex-wrap:wrap}.toolbar strong{color:#c9aa8b}.toolbar button,.actions button{min-height:48px;border:0;border-radius:6px;padding:10px 16px;background:#f1eee8;color:#171411;font:600 14px 'DM Sans',sans-serif}.toolbar .quiet,.actions .quiet{background:#2b2521;color:#eee9e1;border:1px solid #6c5140}button,select,input,textarea{font:inherit}button{cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent}button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:3px solid #c9aa8b;outline-offset:3px}article{background:#171411;border:1px solid #392e26;border-radius:12px;padding:16px;margin:16px 0;overflow:hidden}.cardhead{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}.cardhead h2{margin:.25em 0}.select{display:flex;align-items:center;gap:10px;min-height:44px;color:#c9aa8b}.select input{width:24px;height:24px;accent-color:#c9aa8b}.compare{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:12px}.preview{position:relative;margin:0;min-width:0}.preview img,.preview video{display:block;width:100%;height:auto;max-height:68vh;object-fit:contain;background:#0b0a09;border-radius:8px}.watermark{position:absolute;right:9px;bottom:34px;padding:5px 8px;border-radius:3px;background:#080808aa;color:#eee9e1;font-size:11px;letter-spacing:.025em;pointer-events:none}.preview figcaption,.status,p{color:#aeb8c4;overflow-wrap:anywhere}.credit{display:inline-block;margin-left:4px;color:#c9aa8b}.pick,.note{display:grid;gap:6px;margin-top:12px;color:#c9aa8b}.pick select,.note textarea{width:100%;min-height:44px;padding:10px;border:1px solid #6c5140;border-radius:5px;background:#0b0a09;color:#eee9e1}.actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:12px}.notice{min-height:1.5em;color:#c9aa8b}footer{padding:24px;color:#aeb8c4}@media(max-width:600px){main{padding:calc(12px + env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) 12px max(12px,env(safe-area-inset-left))}.toolbar{top:env(safe-area-inset-top,0px);gap:8px}.toolbar button{flex:1 1 100%;min-height:48px}article{padding:12px}.compare{grid-template-columns:1fr}.preview img,.preview video{max-height:56vh}.actions button{flex:1 1 100%;min-height:48px}}`;
  const waiting=pending.map(item=>`<li>${escape(item.kind)} · SHA ${item.sha.slice(0,12)} · ${Number(item.bytes).toLocaleString('es-ES')} bytes · ${item.status==='error'?'Cuarentena técnica':item.status==='running'?'Procesando':'En cola'} · revisión pendiente</li>`).join('');
  const toolbar=admin?`<section class="toolbar" aria-label="Revisión por lotes"><strong><span id="count">0</span> seleccionadas · <span id="bytes">0</span> bytes</strong><button type="button" class="quiet" data-selection="all">Seleccionar todas</button><button type="button" class="quiet" data-selection="clear">Limpiar selección</button><button type="button" data-batch="approved">Aprobar editorialmente seleccionadas</button><button type="button" class="quiet" data-batch="pending">Devolver seleccionadas</button><label class="pick">Nota para el lote<textarea id="batch-note" maxlength="500" rows="1"></textarea></label><p class="notice" id="notice" role="status" aria-live="polite"></p></section>`:'';
  const script=admin?`<script nonce="${nonce}">(()=>{
    const token=${JSON.stringify(csrf)},count=document.querySelector('#count'),bytes=document.querySelector('#bytes'),notice=document.querySelector('#notice');
    const chosen=()=>[...document.querySelectorAll('.choose:checked')];
    const update=()=>{const rows=chosen();count.textContent=rows.length;bytes.textContent=rows.reduce((n,x)=>n+Number(x.dataset.bytes||0),0).toLocaleString('es-ES')};
    document.querySelectorAll('.choose').forEach(x=>x.addEventListener('change',update));
    document.querySelectorAll('.variant').forEach(select=>select.addEventListener('change',()=>{
      const card=select.closest('[data-card]'),image=card?.querySelector('.sony-preview');
      if(image&&select.value.startsWith('sony-'))image.src='/creative/media/'+card.dataset.card+'/'+select.value;
    }));
    document.querySelector('[data-selection="all"]').addEventListener('click',()=>{document.querySelectorAll('.choose').forEach(x=>x.checked=true);update()});
    document.querySelector('[data-selection="clear"]').addEventListener('click',()=>{document.querySelectorAll('.choose').forEach(x=>x.checked=false);update()});
    let busy=false;
    async function send(decision,rows){
      if(busy)return;
      if(!rows.length){notice.textContent='Selecciona al menos una obra.';return}
      if(!confirm((decision==='approved'?'Aprobar editorialmente ':'Devolver a revisión ')+rows.length+' obra(s)?'))return;
      busy=true;document.querySelectorAll('button').forEach(x=>x.disabled=true);notice.textContent='Guardando decisión privada…';
      const data={csrf:token,decision,items:rows.map(card=>({sha:card.dataset.card,variant:card.querySelector('.variant')?.value||'natural',note:card.querySelector('.review-note')?.value||document.querySelector('#batch-note')?.value||''}))};
      try{const r=await fetch('/creative/review',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const result=await r.json();if(!r.ok||!result.ok)throw Error();notice.textContent='Decisión registrada para '+result.count+' obra(s). Derechos sin cambios; no se publicó contenido.';setTimeout(()=>location.reload(),800)}
      catch{notice.textContent='No se registró la decisión. Actualiza el panel y comprueba el estado.'}
      finally{busy=false;document.querySelectorAll('button').forEach(x=>x.disabled=false)}
    }
    document.querySelectorAll('[data-one]').forEach(button=>button.addEventListener('click',()=>send(button.dataset.one,[button.closest('[data-card]')])));
    document.querySelectorAll('[data-batch]').forEach(button=>button.addEventListener('click',()=>send(button.dataset.batch,chosen().map(x=>x.closest('[data-card]')))));
  })();</script>`:'';
  return `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#080808"><title>TBC Creative Studio · revisión privada</title><style nonce="${nonce}">${css}</style><main><nav><a href="/creative">← Creative Studio</a> · <a href="/library/categories">CMS · Categorías</a> · <span>${escape(role)}${admin?' · aprobación editorial':' · solo lectura'}</span></nav><header><small>TBC OUR COMPANY · CREATIVE STUDIO</small><h1>Revisión de edición</h1><p>${items.length} derivados privados listos para revisión · ${pending.length} archivos en cola o cuarentena. Derechos y visibilidad privada requieren controles separados; esta vista no publica.</p></header><section class="panel" role="status"><h2>Watermark oficial · ${escape(watermark.profileId)}</h2><p>“${escape(watermark.text)}” · ${escape(watermark.font.family)} ${escape(watermark.font.style)} · peso ${watermark.font.weight} · ${Math.round(watermark.opacity*100)} %.</p><p>${watermark.enabled?'Lista para generar':'Bloqueada'} · ${escape(watermark.blockedReason)}. No se aplica sustitución.</p></section>${toolbar}${waiting?`<section class="panel"><h2>Procesamiento pendiente</h2><ul>${waiting}</ul></section>`:''}${cards||'<p>Sin ediciones finalizadas todavía.</p>'}<footer>Las señales técnicas no certifican calidad artística. El historial de pruebas queda oculto y no se vuelve a publicar automáticamente. El máster fotográfico se revela desde ARW.</footer></main>${script}</html>`;
}

export async function creativeCenter(req,res,config,port=4783){
  const pathname=new URL(req.url,'http://127.0.0.1').pathname;
  if(!['/creative','/creative/','/creative/media','/creative/media/','/creative/review'].includes(pathname)&&!pathname.startsWith('/creative/media/'))return res.writeHead(404).end();
  const file=await safe(join(root,'operator.json'));
  const user=JSON.parse(await readFile(file,'utf8'));
  const header=req.headers.authorization||'';
  const valid=(name,password)=>equal(header,'Basic '+Buffer.from(name+':'+password).toString('base64'));
  const admin=user.user==='operator'&&typeof user.password==='string'&&valid(user.user,user.password);
  const reader=typeof config.password==='string'&&valid('tbc',config.password);
  if(!admin&&!reader){res.setHeader('WWW-Authenticate','Basic realm="TBC Creative Studio privado"');res.writeHead(401);return res.end('Autenticación requerida.');}
  if(req.method==='POST'){
    if(pathname!=='/creative/review'||!admin)return jsonReply(res,403,{ok:false,message:'Solo operator puede registrar revisiones.'});
    return postReview(req,res,user,config,port);
  }
  if(req.method!=='GET'){res.writeHead(405,{'Allow':'GET'});return res.end('Solo lectura.');}
  const watermark=await loadWatermarkProfile();
  if(pathname.startsWith('/creative/media/')){
    const match=/^\/creative\/media\/([a-f0-9]{64})\/(edited|darktable|camera|master|graded|signature|scinetone|marked-official|marked-natural|marked-signature|sony-(?:ST|PT|NT|VV2|VV|FL|IN|SH|BW|SE))$/.exec(pathname);
    if(!match)return res.writeHead(404).end();
    return serveAsset(req,res,match[1],match[2],await mediaItems());
  }
  if(pathname==='/creative/media'||pathname==='/creative/media/'){
    const nonce=randomBytes(18).toString('base64');
    const items=await mediaItems();
    const html=renderMedia(items,await pendingMedia(items),admin?'operator':'tbc',nonce,admin?reviewToken(user.csrf):'',await reviewStates(items),watermark);
    res.setHeader('Content-Security-Policy',`default-src 'self'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; img-src 'self'; media-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`);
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
    const html=render(rows,health,available,role,nonce,watermark);
    res.setHeader('Content-Security-Policy',`default-src 'none'; style-src 'nonce-${nonce}'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`);
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Type','text/html; charset=utf-8');res.writeHead(200);return res.end(html);
  }finally{db.close();}
}
