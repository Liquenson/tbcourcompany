import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { spawn } from 'node:child_process';
import { project } from '../media/files.mjs';
import { operator } from './manage-http.mjs';

const escape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const same=(left,right)=>{const a=Buffer.from(left),b=Buffer.from(right);return a.length===b.length&&timingSafeEqual(a,b);};
const signature=(secret,value)=>createHmac('sha256',secret).update('category-config/'+value).digest('hex');

function cli(action,payload){
  return new Promise((resolve,reject)=>{
    const child=spawn('/usr/bin/python3',['-B','scripts/plug/categories.py',action],{
      cwd:project,stdio:['pipe','pipe','pipe'],env:{HOME:process.env.HOME,LANG:'C.UTF-8',PATH:'/usr/bin:/bin'}
    });
    let stdout='',stderr='';
    child.stdout.on('data',chunk=>{stdout+=chunk;if(stdout.length>2*1024*1024)child.kill('SIGKILL');});
    child.stderr.on('data',chunk=>{stderr+=chunk.slice(0,1000);});
    child.once('error',reject);
    child.once('close',code=>{
      if(code!==0)return reject(Error('category worker failed'));
      try{resolve(JSON.parse(stdout));}catch{reject(Error('category result invalid'));}
    });
    if(payload)child.stdin.end(JSON.stringify(payload));else child.stdin.end();
  });
}

function validToken(token,secret){
  const [expires,nonce,mac,...rest]=String(token).split('.');
  if(rest.length||!/^\d{13}$/.test(expires)||Date.now()>Number(expires)||!/^[a-f0-9]{32}$/.test(nonce)||!/^[a-f0-9]{64}$/.test(mac))return false;
  return same(mac,signature(secret,`${expires}.${nonce}`));
}

function reply(res,status,body,headers={}){
  res.writeHead(status,{'Cache-Control':'no-store','Content-Type':'text/html; charset=utf-8',...headers});res.end(body);
}

export async function categoryCenter(req,res,config,port){
  const admin=await operator(req);
  if(!admin){
    if(req.method==='GET')return reply(res,401,'Acceso de operador requerido.',{'WWW-Authenticate':'Basic realm="TBC categorías"'});
    return reply(res,403,'Acceso denegado.');
  }
  if(req.method==='GET'){
    const data=await cli('read');
    const expires=String(Date.now()+15*60*1000),nonce=randomBytes(16).toString('hex');
    const value=`${expires}.${nonce}`;
    const csrf=`${value}.${signature(admin.csrf,value)}`;
    const categories=escape(JSON.stringify(data.categories,null,2));
    const rows=data.categories.map(row=>`<li><strong>${escape(row.label)}</strong><small>${escape(row.mediaType)} · ${row.enabled?'activa':'inactiva'} · ${escape(row.parentId??'raíz')}</small></li>`).join('');
    res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
    return reply(res,200,`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Categorías · TBC Control Center</title><style>body{margin:0;background:#080808;color:#EEE9E1;font:16px system-ui}main{max-width:980px;margin:auto;padding:20px}a{color:#C9AA8B}h1{font:300 clamp(2.2rem,8vw,4rem) Georgia}section,textarea,button{box-sizing:border-box;width:100%}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px}li{list-style:none;background:#171411;border:1px solid #392e26;padding:12px;border-radius:10px}small{display:block;color:#AEB8C4}textarea{min-height:55vh;background:#171411;color:#EEE9E1;border:1px solid #C79B7B;border-radius:8px;padding:12px;font:14px ui-monospace,monospace}button{margin:12px 0;padding:13px;border:0;border-radius:8px;background:#F1EEE8;color:#171411;font-weight:600;min-height:48px}</style><main><nav><a href="/library">Biblioteca</a> · <a href="/creative">Creative Studio</a> · <a href="/agents">Agent Center</a></nav><h1>CMS · Categorías</h1><p>${data.categories.length} categorías configuradas. Añade categorías o subcategorías al JSON; el sistema creará las carpetas privadas que falten. Las rutas locales nunca se muestran en este panel.</p><section>${rows}</section><h2>Configuración editable</h2><form method="post"><input type="hidden" name="csrf" value="${escape(csrf)}"><label for="categories">Árbol de categorías</label><textarea id="categories" name="categories" spellcheck="false" autocapitalize="off" autocomplete="off">${categories}</textarea><button type="submit">Guardar configuración</button></form></main></html>`);
  }
  if(req.method!=='POST')return reply(res,405,'Método no permitido.');
  const origin=req.headers.host===config.host?'https://'+config.host:'http://127.0.0.1:'+port;
  if(req.headers.origin!==origin||req.headers['content-type']!=='application/x-www-form-urlencoded'||
      !/^\d{1,6}$/.test(req.headers['content-length']||'')||Number(req.headers['content-length'])>256000)
    return reply(res,403,'Solicitud no válida.');
  let body='';for await(const chunk of req){body+=chunk;if(body.length>256000)return reply(res,413,'Configuración demasiado grande.');}
  const form=new URLSearchParams(body);
  if([...form.keys()].some(key=>!['csrf','categories'].includes(key))||form.getAll('csrf').length!==1||
      form.getAll('categories').length!==1||!validToken(form.get('csrf'),admin.csrf))return reply(res,403,'Formulario caducado o no válido.');
  let categories;
  try{categories=JSON.parse(form.get('categories'));}catch{return reply(res,400,'JSON de categorías no válido.');}
  try{await cli('save',{categories});}catch{return reply(res,400,'No se pudo validar o guardar la configuración.');}
  res.setHeader('Location','/library/categories');
  return reply(res,303,'Configuración guardada.');
}
