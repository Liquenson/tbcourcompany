import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat } from 'node:fs/promises';

export async function fingerprint(path) {
  const stat = await lstat(path);
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('Regular file required');
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}
const nonempty = v => typeof v === 'string' && v.trim().length > 0;
const sha = v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
export function evaluateRights(records, channel, commercial = true, now = new Date()) {
  if (!Array.isArray(records) || !nonempty(channel)) throw new TypeError('Invalid input');
  const counts = new Map();
  for (const r of records) if (sha(r?.sha256)) counts.set(r.sha256, (counts.get(r.sha256) || 0) + 1);
  return records.map(r => {
    const reasons = [];
    if (!sha(r?.sha256)) reasons.push('invalid-hash');
    if (counts.get(r?.sha256) > 1) reasons.push('duplicate');
    if (!nonempty(r?.author) || !nonempty(r?.evidenceId) || !nonempty(r?.reviewer)) reasons.push('missing-evidence');
    if (r?.decision !== 'approved') reasons.push('not-approved');
    if (!Array.isArray(r?.channels) || !r.channels.includes(channel)) reasons.push('channel-not-approved');
    if (commercial && r?.commercial !== true) reasons.push('commercial-not-approved');
    for (const key of ['audio','imageRights','thirdPartyAssets']) {
      if (!['cleared','not-applicable'].includes(r?.[key])) reasons.push(key+'-unresolved');
    }
    if (r?.expiresAt !== null && (!nonempty(r?.expiresAt) || !Number.isFinite(Date.parse(r.expiresAt)) || Date.parse(r.expiresAt) <= now.getTime())) reasons.push('expired-or-invalid');
    return { sha256: r?.sha256 ?? null, allowed: reasons.length === 0, reasons };
  });
}
