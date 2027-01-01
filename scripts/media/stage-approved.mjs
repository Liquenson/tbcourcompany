import { constants } from 'node:fs';
import { copyFile, link, lstat, open, realpath, rename, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { directory, hash, json, project, save, state } from './files.mjs';
import { check, checkMedia, validateCatalog } from './pages-check.mjs';
import { encode } from './pages.mjs';
import { pagesLimit } from './derive.mjs';

process.umask(0o077);

export async function stageApproved(cwd=project,root=state) {
  check(resolve(cwd)===resolve(project) && resolve(root)===resolve(state) && await realpath(root)===resolve(root),'UNSAFE_STAGE_ROOT');
  const dir=join(cwd,'public','media');
  const current=await checkMedia(dir);
  check(current.items.length===0,'PUBLIC_CATALOG_NOT_EMPTY');
  const candidate=await json(join(root,'reports','pages-candidate.json'));
  const approvals=await json(join(root,'approved.json'));
  check(candidate?.changed===true && Array.isArray(candidate.catalog?.items) && candidate.catalog.items.length>0 &&
    candidate.catalog.items.length===approvals.length,
    'CANDIDATE_NOT_READY');
  check(await hash(join(root,'approved.json'))===candidate.digest,'APPROVALS_CHANGED');
  validateCatalog(candidate.catalog);
  const approvedKeys=new Set(approvals.flatMap(item=>[item.src,item.thumb]));
  const catalogKeys=new Set(candidate.catalog.items.flatMap(item=>[item.src,item.thumb]));
  check(approvedKeys.size===catalogKeys.size && [...approvedKeys].every(key=>catalogKeys.has(key)),
    'CATALOG_APPROVAL_MISMATCH');
  check(candidate.additions.length===catalogKeys.size && candidate.additions.every(key=>catalogKeys.has(key)),
    'UNEXPECTED_CANDIDATE_OBJECTS');
  const objects=join(dir,'objects');
  await directory(objects);
  const previousBytes=await hash(join(dir,'catalog.json'));
  const written=[];
  for (const key of candidate.additions) {
    check(/^objects\/[a-f0-9]{64}\.(?:webp|mp4)$/.test(key),'UNSAFE_OBJECT_KEY');
    const sourceFile=join(root,key), destination=join(dir,key);
    check(await realpath(sourceFile)===sourceFile,'UNSAFE_PRIVATE_OBJECT');
    const sourceStat=await lstat(sourceFile);
    check(sourceStat.isFile() && !sourceStat.isSymbolicLink() && sourceStat.nlink===1 &&
      !(sourceStat.mode&0o077) && sourceStat.size>0 && sourceStat.size<=pagesLimit &&
      await hash(sourceFile)===key.slice(8,72),'PRIVATE_OBJECT_INVALID');
    const temp=join(root,'work',`${process.pid}-${key.slice(8,24)}.public.tmp`);
    try {
      await copyFile(sourceFile,temp,constants.COPYFILE_EXCL);
      const handle=await open(temp,'r+');
      try { await handle.chmod(0o644); await handle.sync(); } finally { await handle.close(); }
      check(await hash(temp)===key.slice(8,72),'PUBLIC_COPY_DIGEST');
      try { await link(temp,destination); }
      catch (error) {
        if (error.code!=='EEXIST') throw error;
        check(await hash(destination)===key.slice(8,72),'PUBLIC_OBJECT_COLLISION');
      }
      written.push({key,bytes:sourceStat.size});
    } finally {
      try { await unlink(temp); } catch (error) { if (error.code!=='ENOENT') throw error; }
    }
  }
  const total=written.reduce((sum,item)=>sum+item.bytes,0);
  check(total===candidate.bytes,'CANDIDATE_SIZE_CHANGED');
  await save(join(root,'reports',`public-catalog-before-${Date.now()}.json`),current);
  const staged=join(root,'work',`${process.pid}-catalog.public.tmp`);
  try {
    await writeFile(staged,encode(candidate.catalog),{flag:'wx',mode:0o644});
    check(await hash(join(dir,'catalog.json'))===previousBytes,'PUBLIC_CATALOG_CHANGED');
    await rename(staged,join(dir,'catalog.json'));
  } finally {
    try { await unlink(staged); } catch (error) { if (error.code!=='ENOENT') throw error; }
  }
  const final=await checkMedia(dir);
  check(encode(final)===encode(candidate.catalog),'PUBLIC_STAGE_INVALID');
  return {items:final.items.length,objects:written.length,bytes:total};
}

if (process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  try { console.log({status:'ok',...(await stageApproved())}); }
  catch (error) { console.error('Staging público interrumpido',error.code??error.name); process.exitCode=1; }
}
