import { createServer } from 'node:http';
import { join } from 'node:path';
import { json, state } from '../media/files.mjs';
import { channels, planSocial } from './planner.mjs';
const escape = s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
import { manage } from '../plug/manage-http.mjs';
import { applyManagement } from '../agents/editorial.mjs';
import { center } from '../agents/center.mjs';
import { configuration, library } from '../plug/library.mjs';
import { creativeCenter } from '../creative/center.mjs';
import { categoryCenter } from '../plug/categories-http.mjs';
const port=Number(process.env.TBC_PORT||4783);
const config=await configuration().catch(()=>null);
const server=createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'");
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Referrer-Policy','no-referrer');
 if(!req.headers.host||!['127.0.0.1:'+port,config?.host].includes(req.headers.host)){
   res.writeHead(403);return res.end('Forbidden');
 }
 try {
  if(config&&req.url==='/library/manage')return await manage(req,res,config,port);
  if(config&&req.url==='/library/categories')return await categoryCenter(req,res,config,port);
  if(config&&new URL(req.url,'http://127.0.0.1').pathname.startsWith('/creative'))return await creativeCenter(req,res,config,port);
  if(config&&req.url.startsWith('/agents')) return await center(req,res,config,port);
  if(req.method!=='GET'){res.writeHead(403);return res.end();}
  if(req.url!=='/'){
    if(config&&req.url.startsWith('/library')) return await library(req,res,config);
    res.writeHead(403);return res.end();
  }
  const assets=await applyManagement(await json(join(state,'dam-catalog.json'),[]));
  const requests=await json(join(state,'social-requests.json'),[]);
  const history=await json(join(state,'social-history.json'),[]);
  const plans=planSocial(assets,requests,history);
  const rows=Object.entries(channels).map(([name,mode])=>'<tr><td>'+escape(name)+'</td><td>'+escape(mode)+'</td><td>'+plans.filter(p=>p.channel===name&&p.allowed).length+'</td></tr>').join('');
  const cards=[['Archivos',assets.length],['Privados',assets.filter(a=>a.visibility==='private').length],['Bloqueados',assets.filter(a=>a.blocked).length],['Publicaciones preparadas',plans.filter(p=>p.allowed).length],['Publicaciones bloqueadas',plans.filter(p=>!p.allowed).length]].map(([label,n])=>'<article><small>'+escape(label)+'</small><strong>'+n+'</strong></article>').join('');
  res.setHeader('Content-Type','text/html; charset=utf-8');
  res.end('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>TBC Control Center</title><style>*{box-sizing:border-box}body{background:#101212;color:#eee;font:16px system-ui;margin:0;padding:24px}main{max-width:900px;margin:auto}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px}article,table{background:#202525;border:1px solid #39423e;border-radius:12px;padding:16px}strong{display:block;font-size:32px}small{color:#b4c6b8}table{width:100%;border-spacing:0}td,th{text-align:left;padding:12px;border-bottom:1px solid #39423e}p{color:#b4c6b8}</style><main><h1>TBC Control Center</h1>'+(config?'<a style="color:#bbdec8" href="/library">Biblioteca privada</a> · <a style="color:#bbdec8" href="/library/categories">CMS · Categorías</a> · <a style="color:#bbdec8" href="/agents">Agent Center</a> · <a style="color:#bbdec8" href="/creative">Creative Studio</a>':'')+'<p>Local · Solo lectura · Simulación</p><section>'+cards+'</section><h2>Redes sociales</h2><table><thead><tr><th>Canal</th><th>Modo</th><th>Preparadas</th></tr></thead><tbody>'+rows+'</tbody></table><p>No se realizan publicaciones ni conexiones externas. Un catálogo vacío puede indicar que aún no se ha importado contenido.</p></main></html>');
 }catch{if(res.headersSent)return res.destroy();res.writeHead(500);res.end('No se pudo leer el estado privado.');}
});
server.listen(port,'127.0.0.1',()=>console.log('TBC Control Center: http://127.0.0.1:'+port));
