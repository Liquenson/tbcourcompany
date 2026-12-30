import { execFileSync } from 'node:child_process';
import { init, state, source, gallery, project } from '../media/files.mjs';
import { scan } from '../media/scan.mjs';
import { refreshCatalog } from './inventory.mjs';
process.umask(0o077);
if(execFileSync('git',['branch','--show-current'],{cwd:project,encoding:'utf8'}).trim()!=='tbc-copyright-protection') throw Error('Wrong branch');
await init();
const assets=await refreshCatalog(state,await scan(source,gallery,{}));
console.log(JSON.stringify({assets:assets.length,blocked:assets.filter(a=>a.blocked).length,private:assets.filter(a=>a.visibility==='private').length}));
