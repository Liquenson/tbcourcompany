// Consultas REST de solo lectura. El token de diagnóstico es independiente de las claves S3.
import { createHash } from 'node:crypto';
import { isTbcAccount } from './r2.mjs';

const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_ZONE_ID: zone, CLOUDFLARE_API_TOKEN: token } = process.env;
const zoneFingerprint = '2b12d0ba1aa20a9fe135efc31aa07512a752d2e4c8d4bbd232ceeac37ef682c5';
if (process.argv.length !== 2 || !isTbcAccount(account) || !zone ||
    createHash('sha256').update(zone).digest('hex') !== zoneFingerprint || !token?.trim()) {
  console.error('Revisar CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_ZONE_ID y CLOUDFLARE_API_TOKEN de lectura para TBC');
  process.exitCode = 2;
} else {
  const tests = [
    ['Zona', 'zones/' + zone, data => ({
      vinculada: data.id === zone && data.name === 'tbcourcompany.com' && data.account.id === account,
      activa: data.status === 'active',
    })],
    ['Pages', 'accounts/' + account + '/pages/projects/tbcourcompany', data => ({
      proyecto: data.name === 'tbcourcompany',
      ramaDePruebas: !!data.production_branch && data.production_branch !== 'agentes-tbcweb',
    })],
  ];
  for (const [name, path, summarize] of tests) {
    try {
      const response = await fetch('https://api.cloudflare.com/client/v4/' + path, {
        method:'GET', redirect:'error', signal:AbortSignal.timeout(15000),
        headers:{ Authorization:'Bearer ' + token },
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        console.error(name, response.status, data.errors?.map(e => e.code).filter(Number.isInteger));
        process.exitCode = 1;
        continue;
      }
      const result = summarize(data.result, data.result_info);
      console.log(name, result);
      if (Object.values(result).includes(false)) process.exitCode = 1;
    } catch {
      console.error(name, 'No se pudo verificar la respuesta');
      process.exitCode = 1;
    }
  }
}
