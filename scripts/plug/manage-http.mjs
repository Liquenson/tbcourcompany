import {DatabaseSync} from 'node:sqlite';
import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {spawn} from 'node:child_process';
import {lstat,realpath,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {project,state} from '../media/files.mjs';
import {classify} from '../dam/catalog.mjs';
import {renderManagement} from './manage-view.mjs';

const same=(a,b)=>{
  const left=Buffer.from(a),right=Buffer.from(b);
  return left.length===right.length && timingSafeEqual(left,right);
};

async function safe(name){
  const path=join(state,name);
  const info=await lstat(path);
  if(await realpath(path)!==path || info.uid!==process.getuid() || info.nlink!==1 ||
      !info.isFile() || info.mode&63) throw Error('private file');
  return path;
}

export async function operator(req){
  const user=JSON.parse(await readFile(await safe('agents/operator.json'),'utf8'));
  if(user.user!=='operator'||typeof user.password!=='string'||user.password.length<32||
     !/^[a-f0-9]{64}$/.test(user.csrf)) throw Error('credentials');
  const expected='Basic '+Buffer.from('operator:'+user.password).toString('base64');
  return same(req.headers.authorization||'',expected)?user:null;
}

const sign=(secret,value)=>createHmac('sha256',secret).update('library-management/'+value).digest('hex');
const reply=(res,code,message)=>{
  res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});
  res.end(JSON.stringify(typeof message==='string'?{ok:false,message}:message));
};

function dispatch(data){
  return new Promise((resolve,reject)=>{
    const child=spawn('/usr/bin/python3',['-B','scripts/plug/management.py'],{
      cwd:project,stdio:['pipe','pipe','ignore'],timeout:600000,
      env:{HOME:process.env.HOME,LANG:'C.UTF-8',PATH:'/usr/bin:/bin'}
    });
    let text='';
    child.stdout.on('data',buf=>{text+=buf;});
    child.stdin.on('error',reject);
    child.once('error',reject);
    child.once('close',code=>{
      try{
        if(code!==0) throw Error('worker');
        resolve(JSON.parse(text));
      }catch(e){reject(e);}
    });
    child.stdin.end(JSON.stringify(data));
  });
}

let busy=false;
let lastUnauthenticatedLog=0;
export async function manage(req,res,config,port){
  const post=req.method==='POST';
  if(!post&&req.method!=='GET')return reply(res,405,'Método no permitido.');
  const user=await operator(req);
  if(!user){
    if(!post)res.setHeader('WWW-Authenticate','Basic realm="TBC operador"');
    const now=Date.now();
    if(now-lastUnauthenticatedLog>=60_000){
      lastUnauthenticatedLog=now;
      console.warn('TBC media management: unauthorized request rejected.');
    }
    return reply(res,req.headers.authorization?403:401,'Acceso denegado. Actualiza la página.');
  }
  const db=new DatabaseSync(await safe('plug/catalog.db'),{timeout:1500});
  const deny=(status=403)=>{
    if(post)try{
      db.prepare("INSERT INTO management_log(actor,action,result) VALUES('operator','http','denied')").run();
    }catch{console.warn('TBC media management: denied-request audit write unavailable.');}
    return reply(res,status,'Acceso denegado. Actualiza la página.');
  };
  let data;
  try{
    const rev=db.prepare('SELECT revision FROM management_control').get().revision;
    const now=Math.floor(Date.now()/1000);
    if(!post){
      const nonce=randomBytes(18).toString('base64');
      const value=rev+'.'+(now+900)+'.'+randomBytes(16).toString('hex');
      const csrf=value+'.'+sign(user.csrf,value);
      const rows=db.prepare(`SELECT m.uid AS id,m.name,m.sha,m.bytes,m.state,m.changed,
        json_extract(j.meta,'$.shape') AS shape,
        (f.present AND NOT f.duplicate AND j.status='done') AS preview
        FROM managed m LEFT JOIN files f USING(name,sha)
        LEFT JOIN jobs j ON m.sha=j.sha AND j.profile=720
        WHERE f.present OR m.state IN ('archived','trash','deleted')
        ORDER BY m.name,m.changed DESC`).all().map(row=>({...row,preview:!!row.preview,type:classify(row.name)}));
      res.setHeader('Content-Security-Policy',`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; img-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`);
      res.setHeader('Content-Type','text/html; charset=utf-8');
      return res.end(renderManagement({rows,csrf,nonce}));
    }
    const origin=req.headers.host===config.host?'https://'+config.host:'http://127.0.0.1:'+port;
    if(req.headers.origin!==origin||!/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers['content-type']||'')||
       !/^\d{1,5}$/.test(req.headers['content-length']||'')||Number(req.headers['content-length'])>65536)return deny();
    let body='';
    for await(const part of req){body+=part;if(body.length>65536)return deny();}
    try{data=JSON.parse(body);}catch{return deny();}
    if(!data||typeof data.csrf!=='string'||!Array.isArray(data.ids)||
       !['exclude','archive','trash','restore','prepare','delete'].includes(data.action)||
       Object.keys(data).some(k=>!['action','ids','csrf','challenge','phrase'].includes(k)))return deny();
    const parts=data.csrf.split('.');
    if(parts.length!==4 || parts[0]!==String(rev) || !/^\d+$/.test(parts[1]) || Number(parts[1])<now ||
       !same(parts[3],sign(user.csrf,parts.slice(0,3).join('.'))))return deny();
    data.revision=rev;
    delete data.csrf;
    if(busy)return deny(409);
  }finally{db.close();}
  busy=true;
  try{
    const result=await dispatch(data);
    return reply(res,result.ok?200:409,result);
  }catch{return reply(res,503,'Comprueba el estado antes de reintentar.');}
  finally{busy=false;}
}

const fonts=new Map([['/library/fonts/dm.woff2','dm-sans'],['/library/fonts/cormorant.woff2','cormorant-garamond']]);
export async function font(req,res){
  const family=fonts.get(req.url);
  if(!family)return reply(res,404,'Fuente no disponible.');
  const path=join(project,'node_modules','@fontsource-variable',family,'files',family+'-latin-wght-normal.woff2');
  const content=await readFile(path);
  res.writeHead(200,{'Content-Type':'font/woff2'});
  res.end(content);
}
