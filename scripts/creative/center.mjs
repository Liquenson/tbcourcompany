import { DatabaseSync } from 'node:sqlite';
import { lstat, readFile, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { state } from '../media/files.mjs';

const root=join(state,'agents');
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const equal=(a,b)=>{const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);};

const modules=[
  {name:'Media Library · DAM',agents:[1,2,3,4,5,6,10],tools:['ExifTool','FFprobe','ImageMagick','Pillow'],route:'/library'},
  {name:'Photo Studio',agents:[6,7,9,10],tools:['ImageMagick','Pillow'],route:'/library?Tipo=Fotografía'},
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
  return `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#080808"><title>TBC Creative Studio · Control Center</title><style nonce="${nonce}">${css}</style><main><nav class="top"><a href="/">← TBC Control Center</a><span class="badge">${escape(role)} · Solo lectura</span></nav><header><small>TBC OUR COMPANY · CREATIVE STUDIO V3</small><h1>Creative Studio</h1><p>Preparación privada no destructiva. Los archivos fuente quedan intactos; solo se mostrarán operaciones cuya herramienta local y evidencia estén disponibles.</p></header><section class="panel" aria-labelledby="resources"><h2 id="resources">Recursos y protecciones</h2><dl><div><dt>Supervisor</dt><dd>${health&&health.beat>Date.now()/1000-45?'Activo':'Sin señal'}</dd></div><div><dt>RAM disponible</dt><dd>${Number.isFinite(stats.ram)?stats.ram+' MiB':'—'}</dd></div><div><dt>Swap</dt><dd>${Number.isFinite(stats.swap)?stats.swap+' / '+(stats.total??'?')+' MiB':'—'}</dd></div><div><dt>PSI memoria (10 s)</dt><dd>${Number.isFinite(stats.psiMemSome)?stats.psiMemSome+'% some · '+(stats.psiMemFull??0)+'% full':'—'}</dd></div><div><dt>Intercambio reciente</dt><dd>${Number.isFinite(stats.swapInMiBs)?stats.swapInMiBs+' MiB/s in · '+(stats.swapOutMiBs??0)+' MiB/s out':'—'}</dd></div><div><dt>Disco libre</dt><dd>${Number.isFinite(stats.disk)?Math.round(stats.disk/1024)+' GiB':'—'}</dd></div><div><dt>Temperatura CPU</dt><dd>${Number.isFinite(stats.temp)?stats.temp+' °C':'No disponible'}</dd></div><div><dt>Política</dt><dd>Una tarea multimedia pesada</dd></div></dl><p>${health?.pressure?`La cola mantiene la presión de recursos: ${escape(health.pressure)}.`:'El supervisor no informa presión de recursos en esta muestra.'} La GPU y sus codificadores no se consideran verificados por figurar en la compilación de FFmpeg.</p></section><h2>Módulos</h2><section class="grid">${modulesHtml}</section><h2>Agentes coordinados · ${rows.length}</h2><div class="panel table-wrap"><table><thead><tr><th>Agente</th><th>Modo</th><th>Hechas</th><th>Pendientes</th><th>Fallidas</th><th>Último resultado</th></tr></thead><tbody>${agentHtml}</tbody></table></div><footer>Ollama: qwen2.5-coder:1.5b está instalado, pero no es un modelo visual. La inferencia visual avanzada no está habilitada. Credenciales sociales, publicación automática y cobros siguen fuera del alcance de esta vista de solo lectura.</footer></main></html>`;
}

export async function creativeCenter(req,res,config){
  const pathname=new URL(req.url,'http://127.0.0.1').pathname;
  if(!['/creative','/creative/'].includes(pathname))return res.writeHead(404).end();
  const file=await safe(join(root,'operator.json'));
  const user=JSON.parse(await readFile(file,'utf8'));
  const header=req.headers.authorization||'';
  const valid=(name,password)=>equal(header,'Basic '+Buffer.from(name+':'+password).toString('base64'));
  const admin=user.user==='operator'&&typeof user.password==='string'&&valid(user.user,user.password);
  const reader=typeof config.password==='string'&&valid('tbc',config.password);
  if(!admin&&!reader){res.setHeader('WWW-Authenticate','Basic realm="TBC Creative Studio privado"');res.writeHead(401);return res.end('Autenticación requerida.');}
  if(req.method!=='GET'){res.writeHead(405,{'Allow':'GET'});return res.end('Solo lectura.');}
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
    for(const [name,path] of [['ExifTool','/usr/bin/exiftool'],['FFprobe','/usr/bin/ffprobe'],['FFmpeg','/usr/bin/ffmpeg'],['ImageMagick','/usr/bin/magick'],['Ollama','/usr/local/bin/ollama']]){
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
