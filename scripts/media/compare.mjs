import { join } from 'node:path';
import sharp from 'sharp';
import { run, videoInput } from './scan.mjs';

// Visual triage only. A small pixel distance cannot establish identity or rights.
async function sample(root, file) {
  const path = join(root, file.path);
  if (file.type === 'photo') {
    return sharp(path).autoOrient().resize(32, 32, { fit: 'fill' }).toColourspace('srgb').removeAlpha().raw().toBuffer();
  }
  const frames = [];
  for (const fraction of [0.33, 0.67]) {
    const { stdout } = await run('ffmpeg', ['-nostdin','-v','error',...videoInput,
      '-ss',String(file.duration * fraction),'-threads','2','-i',path,'-frames:v','1','-vf','scale=32:32',
      '-pix_fmt','rgb24','-f','rawvideo','pipe:1'], { encoding: 'buffer', timeout: 60000 });
    if (stdout.length !== 3072) throw Error('Fotograma incompleto');
    frames.push(stdout);
  }
  return Buffer.concat(frames);
}

export async function compare(source, gallery, report, { types } = {}) {
  const allowed = types === undefined ? null : new Set(types);
  const refs = new Map();
  for (const p of report.published) if (!p.skip && (!allowed || allowed.has(p.type))) refs.set(p, await sample(gallery, p));
  const results = [];
  for (const f of report.originals) {
    if (f.skip || f.duplicate || (allowed && !allowed.has(f.type))) continue;
    const pixels = await sample(source, f);
    const candidates = [];
    for (const [p, other] of refs) {
      if (p.section !== f.section || pixels.length !== other.length) continue;
      const mae = pixels.reduce((sum, value, i) => sum + Math.abs(value - other[i]), 0) / pixels.length;
      const durationDelta = Math.abs((p.duration || 0) - (f.duration || 0));
      candidates.push({ path: p.path, mae, durationDelta });
    }
    const nearest = candidates.sort((a,b) => a.mae - b.mae)[0];
    results.push({ id: f.id, nearest, similar: !!nearest && nearest.mae < 6 && nearest.durationDelta < 1 });
  }
  return results;
}
