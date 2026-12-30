import { DatabaseSync } from 'node:sqlite';
import { readFile, lstat, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { state } from '../media/files.mjs';
import { escape as esc } from '../copyright/credits.mjs';

const root=join(state,'agents');
const actions=new Map([['start','Iniciar'],['pause','Pausar'],['resume','Reanudar'],['stop','Detener'],['run','Ejecutar']]);
const read=(db,sql,...params)=>db.prepare(sql).all(...params);
const write=(db,sql,...params)=>db.prepare(sql).run(...params);
const same=(a,b)=>{
  const left=Buffer.from(a), right=Buffer.from(b);
  return left.length===right.length && timingSafeEqual(left,right);
};
const stamp=t=>t?new Date(t*1000).toLocaleString('es-ES',{timeZone:'Atlantic/Canary'}):'—';
const number=i=>String(i).padStart(2,'0');
const revision=rows=>rows.map(r=>r.id+'-'+r.revision).join(',');
const token=(key,target,rows,until)=>createHmac('sha256',key).update([target,revision(rows),until].join('|')).digest('hex');
const group=(all,t)=>all.filter(r=>t==='a'+r.id||t==='d'+r.dept);
const audit=(db,user,action,target,result)=>write(db,'INSERT INTO events(actor,action,target,result) VALUES(?,?,?,?)',user,action,target,result);
const reply=(res,code,body='')=>{res.writeHead(code);res.end(body);};

async function safe(name){
  const path=join(root,name);
  const s=await lstat(path);
  if(await realpath(path)!==path||!s.isFile()||s.nlink!==1||s.mode&63||s.uid!==process.getuid()) throw Error('private state');
  return path;
}

function form(key,target,rows){
  if(!key) return '';
  const until=Math.floor(Date.now()/1000)+600;
  return `<form method="post" action="/agents/control">
    <input type="hidden" name="target" value="${esc(target)}">
    <input type="hidden" name="until" value="${until}">
    <input type="hidden" name="csrf" value="${token(key,target,rows,until)}">
    ${[...actions].map(([value,label])=>`<button name="action" value="${value}">${label}</button>`).join('')}</form>`;
}

function control(db,body,key){
  const p=new URLSearchParams(body);
  if(p.size!==4||!['action','target','until','csrf'].every(k=>p.getAll(k).length===1))return false;
  const action=p.get('action'),target=p.get('target'),until=Number(p.get('until'));
  const now=Math.floor(Date.now()/1000);
  if(!actions.has(action)||!Number.isSafeInteger(until)||until<now||until>now+600)return false;
  db.exec('BEGIN IMMEDIATE');
  try{
    const rows=group(read(db,'SELECT * FROM agents ORDER BY id'),target);
    if(!rows.length||!same(p.get('csrf'),token(key,target,rows,until))){
      db.exec('ROLLBACK');
      return false;
    }
    for(const r of rows){
      const mode=({start:'activo',stop:'detenido',pause:'pausado',resume:'activo'})[action]||r.mode;
      if(action==='run'&&r.mode!=='activo'||action==='resume'&&r.mode!=='pausado'||action==='pause'&&r.mode==='detenido')continue;
      write(db,`UPDATE agents SET mode=?,revision=revision+1 WHERE id=?`,mode,r.id);
      if(action==='stop')write(db,"UPDATE tasks SET state='cancelled',ended=unixepoch(),summary='Detenido por operador' WHERE agent=? AND state IN ('queued','running')",r.id);
      if(action==='run'||action==='start')write(db,"INSERT OR IGNORE INTO tasks(agent,reason) VALUES(?,'operador')",r.id);
    }
    audit(db,'operator',action,target,'aceptado');
    db.exec('COMMIT');
    return true;
  }catch(e){db.exec('ROLLBACK');throw e;}
}

function render(db,key){
  const agents=read(db,'SELECT * FROM agents ORDER BY id');
  const health=read(db,'SELECT * FROM health')[0];
  const live=health?.beat>Date.now()/1000-45;
  const stats=JSON.parse(health?.resources||'{}');
  const history=new Map(agents.map(r=>[r.id,read(db,'SELECT * FROM tasks WHERE agent=? ORDER BY id DESC LIMIT 6',r.id)]));
  const labels={done:'Completada',failed:'Fallida',running:'En ejecución',queued:'En cola',cancelled:'Cancelada'};
  function card(a){
    const tasks=history.get(a.id);
    const active=tasks.find(t=>['queued','running'].includes(t.state));
    const last=tasks.find(t=>t.started);
    const previous=tasks.find(t=>t.ended);
    const counts=read(db,`SELECT count(*) FILTER(WHERE state='done') AS done,count(*) FILTER(WHERE state='failed') AS failed,
      count(*) FILTER(WHERE state IN ('queued','running')) AS pending FROM tasks WHERE agent=?`,a.id)[0];
    const deps=JSON.parse(a.deps);
    const waiting=deps.filter(d=>history.get(d)?.[0]?.state!=='done');
    const reason=[previous?.blocked,active?.state==='queued'&&waiting.length?'Espera a '+waiting.map(number).join(', '):'',
      health?.pressure&&a.id!==29?'Presión de '+health.pressure:'',!live?'Sin señal reciente del supervisor':''].filter(Boolean).join(' · ');
    const status=a.mode!=='activo'?a.mode:!live?'Sin señal':active?labels[active.state]:previous?.state==='failed'?'Fallo':previous?.blocked?'Limitado':previous?'En espera':'Sin ejecutar';
    return `<article id="a${a.id}"><small>${number(a.id)} · ${esc(a.dept)} · ${esc(status)}</small>
      <h3>${esc(a.name)}</h3><p>${esc(a.capability)}</p>
      ${reason?`<p class="warn">${esc(reason)}</p>`:''}
      <p>${counts.done} completadas · ${counts.pending} pendientes · ${counts.failed} fallidas</p>
      <p>Última · ${stamp(last?.started)}<br>Próxima · ${a.mode!=='activo'?'Suspendida':active?.state==='queued'?'En cola desde '+stamp(active.created):a.due?stamp(a.due):'Por evento o solicitud'}</p>
      <p>${esc(previous?.summary||'Sin resultado todavía')}</p>
      <details><summary>Recursos, permisos e historial</summary>
      <p>Dependencias · ${deps.map(number).join(', ')||'Ninguna'}<br>Permiso local · ${esc(a.capability)}<br>Sin publicación, cobros ni aprobación.</p>
      ${tasks.map(t=>`<p>${stamp(t.started||t.created)} · ${labels[t.state]} · ${esc(t.reason)} · intento ${t.attempts}<br>${esc(t.summary||'')}${t.ms!=null?`<br>${t.ms} ms · CPU ${t.cpu} s · RSS ${(t.rss/1024).toFixed(1)} MiB`:''}</p>`).join('')}</details>
      ${form(key,'a'+a.id,[a])}</article>`;
  }
  return `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>TBC · Agent Center</title><style>
  *{box-sizing:border-box}body{margin:0;background:#101212;color:#edf2ed;font:16px/1.5 system-ui}main{max-width:1450px;margin:auto;padding:clamp(14px,4vw,56px)}
  a,summary,small{color:#bcdec9}summary{cursor:pointer;padding:10px 0}article,header{background:#1b2221;padding:20px;border:1px solid #384942;border-radius:16px;overflow-wrap:anywhere}
  h1{font-size:clamp(2rem,6vw,4rem);letter-spacing:-.04em;margin:.2em 0}h3{margin:6px 0;font-size:1.35rem}
  h2{margin-top:42px}p{color:#c3cec8}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:16px}
  form,nav{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}button{background:#293933;border:1px solid #537163;color:white;padding:10px;border-radius:8px;min-height:44px;font:inherit;cursor:pointer}
  button[value=run]{background:#c0e8d0;color:#122218}button[value=stop],.warn{color:#ffbd96}a{padding:6px 8px}button:hover{border-color:white}
  </style><main><nav><a href="/">← Control Center</a><a href="/library">Biblioteca</a><a href="/agents${key?'/manage':''}">Actualizar</a></nav>
  <header><small>TBC OUR COMPANY · ${agents.length} AGENTES</small><h1>Agent Center</h1>
  <p>Supervisor · ${live?'Activo':'Sin señal reciente'} · ${stamp(health?.beat)} · Canarias</p>
  ${health?`<p>RAM disponible ${stats.ram} MiB · Swap ${stats.swap}/${stats.total} MiB · Disco libre ${Math.round(stats.disk/1024)} GiB · ${stats.temp??'—'} °C</p>`:''}
  ${key?'<p>Operador local. Pausar deja terminar el trabajo actual. Detener cancela la tarea. Los controles del supervisor afectan a su auditoría semanal. Los formularios caducan en diez minutos.</p>':'<a href="/agents/manage">Acceso de operador</a>'}
  </header>
  ${[...new Set(agents.map(a=>a.dept))].map(d=>{
    const rows=group(agents,'d'+d);
    return `<h2>${esc(d)} · ${rows.length}</h2>${form(key,'d'+d,rows)}<section>${rows.map(card).join('')}</section>`;
  }).join('')}</main></html>`;
}

export async function center(req,res,config,port){
  const path=req.url;
  if(!['/agents','/agents/manage','/agents/control'].includes(path))return reply(res,404);
  const post=path==='/agents/control';
  if(req.method!==(post?'POST':'GET'))return reply(res,405);
  const user=JSON.parse(await readFile(await safe('operator.json'),'utf8'));
  if(user.user!=='operator'||typeof user.password!=='string'||user.password.length<32||!/^[a-f0-9]{64}$/.test(user.csrf))throw Error('operator');
  const valid=(name,pass)=>same(req.headers.authorization||'','Basic '+Buffer.from(name+':'+pass).toString('base64'));
  const admin=valid(user.user,user.password);
  const reader=valid('tbc',config.password);
  const queue=await safe('queue.db');
  const db=new DatabaseSync(queue,{timeout:2500});
  try{
    if(!admin&&(!reader||path!=='/agents')){
      if(post)audit(db,reader?'lector':'anónimo','control','-','denegado');
      if(!post)res.setHeader('WWW-Authenticate','Basic realm="TBC '+(path==='/agents'?'privado':'operador')+'"');
      return reply(res,post&&reader?403:401);
    }
    if(post){
      const origin=req.headers.host===config.host?'https://'+config.host:'http://127.0.0.1:'+port;
      const deny=()=>{audit(db,'operator','control','-','denegado');return reply(res,403);};
      if(req.headers.origin!==origin||req.headers['content-type']!=='application/x-www-form-urlencoded'||
          !/^\d{1,4}$/.test(req.headers['content-length']||'')||Number(req.headers['content-length'])>1024)return deny();
      let body='';
      for await(const part of req){body+=part;if(body.length>1024)return deny();}
      if(!control(db,body,user.csrf))return deny();
      res.setHeader('Location','/agents/manage');
      return reply(res,303);
    }
    res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    res.setHeader('Content-Type','text/html; charset=utf-8');
    return reply(res,200,render(db,path==='/agents/manage'?user.csrf:null));
  }finally{db.close();}
}
