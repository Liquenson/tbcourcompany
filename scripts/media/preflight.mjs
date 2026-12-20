import { required, r2, probeBucket } from './r2.mjs';

const args = process.argv.slice(2);
if (args.length > 1 || (args.length && args[0] !== '--remote')) throw Error('Solo se admite --remote');
const missing = required.filter(key => !process.env[key]?.trim());
if (missing.length) {
  console.error('Faltan variables de R2', missing.join(', '));
  process.exitCode = 2;
} else {
  let connection;
  try {
    connection = r2();
    console.log('Configuración local válida. El permiso de escritura sigue sin comprobar.');
    if (args.length) console.log(await probeBucket(connection));
  } catch (error) {
    console.error('Comprobación de R2 fallida', error.code === 'R2_TARGET_MISMATCH'
      ? 'Cuenta o bucket ajenos a TBC' : error.$metadata?.httpStatusCode ?? 'configuración, red o integridad');
    process.exitCode = 1;
  } finally { connection?.client.destroy(); }
}
