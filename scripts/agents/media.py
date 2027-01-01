"""One private agent per invocation. The supervisor owns retries and ordering."""
import collections
import contextlib
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import sys
import tempfile
import time

from PIL import Image, ImageStat

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'plug'))
import worker as w
from verify import probe

STATE = Path.cwd()/'.tbc-media/agents'


def require(ok):
    if not ok:
        raise ValueError('inconsistent media')


def save(name, value):
    require(STATE.resolve() == STATE and not STATE.stat().st_mode & 0o077)
    with tempfile.NamedTemporaryFile('w', dir=STATE, delete=False) as out:
        json.dump(value, out, ensure_ascii=False)
    os.replace(out.name, STATE/name)


def capacity():
    if (shutil.disk_usage(w.BASE).free < 6*1024*w.MiB or
            sum(x.stat().st_size for x in w.BASE.iterdir()) > 18*1024*w.MiB):
        raise OSError('storage limit')


@contextlib.contextmanager
def original(row):
    root = w.source()
    try:
        with w.opened(root, row['name']) as f:
            yield f
    finally:
        os.close(root)


def inventory(db):
    if db.execute('PRAGMA user_version').fetchone()[0] < 4:
        return [dict(row) for row in db.execute(
            'SELECT sha,bytes,duplicate FROM files WHERE present ORDER BY sha,bytes,duplicate')]
    return [dict(row) for row in db.execute("""
        SELECT files.sha,files.bytes,files.duplicate,coalesce(m.state,'active') AS state
        FROM files LEFT JOIN managed m USING(name,sha)
        WHERE files.present AND coalesce(m.state,'active') IN ('active','excluded')
        ORDER BY files.sha,files.bytes,files.duplicate,state""")]


def scan(db):
    start=time.monotonic()
    before = db.execute('SELECT max(rowid) FROM audit').fetchone()[0] or 0
    root = w.source()
    try:
        w.scan(db, root, False)
    finally:
        os.close(root)
    changes = collections.Counter(row[0] for row in db.execute(
        'SELECT event FROM audit WHERE rowid>?', (before,)))
    pending, = db.execute("""SELECT count(*) FROM files JOIN jobs USING(sha)
        WHERE present AND NOT duplicate AND status IN ('queued','running')""").fetchone()
    summary = (f"{len(inventory(db))} SHA-256 comprobados · {changes['new']} altas · "
               f"{changes['changed']} cambios · {changes['removed']} bajas · {pending} pendientes")
    with db:
        db.execute("INSERT INTO audit(event,detail) VALUES('scan',?)",
                   (json.dumps(dict(seconds=round(time.monotonic()-start,2),jobs=0,errors=0,
                                    pending=pending,source='supervisor')),))
    return dict(summary=summary, changed=bool(changes or pending))


def eligible(db, all_profiles=False):
    for row in db.execute("""SELECT name,sha,status,profile,meta FROM files JOIN jobs USING(sha)
            WHERE present AND NOT duplicate AND status!='error' AND (profile=720 OR ?) ORDER BY bytes""",
            (all_profiles,)).fetchall():
        require(re.fullmatch('[a-f0-9]{64}', row['sha']) and row['profile'] in (720,1080))
        yield row


def kind(row):
    ext = Path(row['name']).suffix.lower()
    return 8 if ext in w.VIDEO else 9 if ext == '.arw' else 7


def metadata(db, rows):
    extracted = errors = 0
    for row in rows:
        try:
            meta = json.loads(row['meta'] or '{}')
            if not meta:
                with original(row) as f:
                    meta = w.metadata(f, row['name'])
                    require(w.digest(f) == row['sha'])
                with db:
                    db.execute('UPDATE jobs SET meta=? WHERE sha=? AND profile=720',
                               (json.dumps(meta), row['sha']))
                extracted += 1
            require(meta['w'] > 0 and meta['h'] > 0 and meta['FileType'])
            if kind(row) == 8:
                require(meta['codec'] and meta['duration'] > 0)
        except (ValueError, KeyError, TypeError, OSError, w.subprocess.SubprocessError) as exc:
            errors += 1
            with db:
                db.execute("UPDATE jobs SET status='error',meta=? WHERE sha=? AND profile=720",
                           (json.dumps({'FileType':Path(row['name']).suffix.upper().lstrip('.'),
                                        'error':type(exc).__name__}),row['sha']))
                db.execute("INSERT INTO audit(event,sha,detail) VALUES('metadata-review',?,?)",
                           (row['sha'],type(exc).__name__))
    return f'{len(rows)} fichas revisadas · {extracted} extraídas · {errors} en cuarentena técnica'


def classify(db, rows):
    counts = collections.Counter()
    with db:
        for row in rows:
            meta = json.loads(row['meta'])
            shape = w.orientation(meta['w'], meta['h'])
            counts[shape] += 1
            if meta.get('shape') != shape:
                meta['shape'] = shape
                db.execute('UPDATE jobs SET meta=? WHERE sha=? AND profile=720',
                           (json.dumps(meta), row['sha']))
    return ' · '.join(f'{key} {counts[key]}' for key in
                      ('vertical','horizontal','cuadrado','panorámico'))


def duplicates(db):
    with db:
        db.execute("""INSERT OR IGNORE INTO holds SELECT sha FROM files
                     WHERE present GROUP BY sha HAVING count(*)>1""")
        db.execute('UPDATE files SET duplicate=1 WHERE present AND sha IN (SELECT sha FROM holds)')
        groups, copies = db.execute("""SELECT count(*),coalesce(sum(n),0) FROM
            (SELECT count(*) n FROM files WHERE present GROUP BY sha HAVING count(*)>1)""").fetchone()
        held, = db.execute('SELECT count(*) FROM files WHERE present AND duplicate').fetchone()
        require(held >= copies)
    return f'{groups} grupos duplicados · {copies} apariciones · {held} retenidas'


def check_webp(path, limit):
    with Image.open(path, formats=['WEBP']) as image:
        require(max(image.size) <= limit and not image.getexif())
        image.load()
        return image.size


def thumbnail(row):
    path = w.BASE/(row['sha']+'.thumb.webp')
    if path.exists():
        check_webp(path, 480)
        return 0
    capacity()
    with original(row) as f, tempfile.TemporaryDirectory(dir=w.BASE) as tmp:
        target = Path(tmp)/'thumb.webp'
        fd = f.fileno()
        src = f'/proc/self/fd/{fd}'
        if kind(row) == 8:
            w.run('ffmpeg','-nostdin','-v','error','-threads','2','-filter_threads','2',
                  '-protocol_whitelist','file','-f','mov','-i',src,'-frames:v','1',
                  '-vf',"scale='min(iw,480)':'min(ih,480)':force_original_aspect_ratio=decrease",
                  '-map_metadata','-1',target,fd=fd)
        else:
            meta = json.loads(row['meta']) if row['meta'] else w.metadata(f, row['name'])
            src, raw = w.image_input(src, Path(row['name']).suffix.lower(), meta, fd)
            w.run('convert',src,'-auto-orient','-strip','-resize','480x480>',target,fd=fd,data=raw)
        check_webp(target, 480)
        require(w.digest(f) == row['sha'])
        target.replace(path)
    return 1


def validate(row, meta):
    p = row['profile']
    if kind(row) == 8:
        info = probe(w.BASE/(row['sha']+f'.{p}.mp4'))
        stream, *audio = info['streams']
        width,height = stream['width'],stream['height']
        require(stream['codec_name']=='h264' and stream['pix_fmt']=='yuv420p')
        require(all(a['codec_name']=='aac' for a in audio))
        require(min(width,height)<=p and max(width,height)<=p*16//9)
        require(abs(float(info['format']['duration'])-meta['duration'])<0.5)
    else:
        width,height = check_webp(w.BASE/(row['sha']+'.photo.webp'),1920)
        if kind(row) == 9:
            require(meta['FileType']=='ARW')
    require(width<=meta['w'] and height<=meta['h'])
    require(abs(width/height-meta['w']/meta['h'])<0.015)


def optimize(db, agent):
    if agent == 9:
        from creative_media import process_raw
        return process_raw(db)
    if agent == 8:
        from creative_media import process_video
        return process_video(db)
    count = made = errors = 0
    for row in eligible(db, True):
        if kind(row) != agent:
            continue
        # ARW is developed from the sensor mosaic by RAW Processing (agent 09).
        # Never route a RAW source through the embedded-JPEG preview path here.
        if agent == 7 and kind(row) == 9:
            continue
        count += 1
        sha,p = row['sha'],row['profile']
        key = sha,p
        try:
            if row['status']=='done' and w.complete(sha,p,agent==8):
                validate(row, json.loads(row['meta']))
                continue
            capacity()
            with db:
                db.execute("UPDATE jobs SET status='running' WHERE sha=? AND profile=?", key)
            with original(row) as f:
                encoded = w.derive(f,row['name'],sha,p)
            validate(row,json.loads(encoded))
            with db:
                db.execute("UPDATE jobs SET meta=?,status='done' WHERE sha=? AND profile=?",
                           (encoded,*key))
                db.execute("INSERT INTO audit(event,sha,detail) VALUES('done',?,?)",key)
            made += 1
        except (ValueError, KeyError, TypeError, OSError, w.subprocess.SubprocessError) as exc:
            with db:
                db.execute("UPDATE jobs SET status='error' WHERE sha=? AND profile=?",key)
                db.execute("INSERT INTO audit(event,sha,detail) VALUES('error',?,?)",
                           (sha,type(exc).__name__))
            errors += 1
    require(not errors)
    return f'{count} derivados comprobados · {made} generados'


def dam(db):
    require(db.execute('PRAGMA integrity_check').fetchone()[0]=='ok')
    total,private,held,ready,review = db.execute("""SELECT count(*),coalesce(sum(visibility='private'),0),
        coalesce(sum(duplicate),0),coalesce(sum(NOT duplicate AND status='done'),0),
        coalesce(sum(NOT duplicate AND status='error'),0) FROM files
        JOIN jobs USING(sha) JOIN attribution USING(sha) WHERE present AND profile=720""").fetchone()
    require(total == len(inventory(db)) == private)
    require(held+ready+review == total)
    for row in eligible(db,True):
        require(row['status']=='done' and w.complete(row['sha'],row['profile'],kind(row)==8))
    return f'{total} privadas · {ready} derivadas completas · {held} duplicadas retenidas · {review} en revisión · SQLite íntegro'


def visual(rows):
    results = {}
    for row in rows:
        with Image.open(w.BASE/(row['sha']+'.thumb.webp'),formats=['WEBP']) as image:
            require(max(image.size)<=480)
            rgb = image.convert('RGB')
            stats = ImageStat.Stat(rgb.convert('L'))
            results[row['sha']] = dict(luminance=round(stats.mean[0],2),
                                       contrast=round(stats.stddev[0],2),
                                       rgb=[round(x) for x in ImageStat.Stat(rgb).mean])
    save('visual.json',results)
    return f'{len(results)} miniaturas · luminancia, contraste y RGB · sin modelo visual'


def marks(db):
    # Opt-in only. Bind each private export to both the source and its current credit.
    from credits import export
    allowed=STATE/'watermark-orders.json'
    made=count=0
    if allowed.exists() or allowed.is_symlink():
        require(allowed.resolve()==allowed and allowed.is_file() and allowed.stat().st_nlink==1
                and not allowed.stat().st_mode & 0o077 and allowed.stat().st_size<=1024*1024)
        orders=json.loads(allowed.read_text())
        require(isinstance(orders,list))
        for order in orders:
            require(set(order)=={'sha','artist','brand','instagram','privateExport'}
                    and order['privateExport'] is True and re.fullmatch('[a-f0-9]{64}',order['sha']))
            match=db.execute("""SELECT token FROM attribution JOIN files USING(sha) JOIN jobs USING(sha)
                  WHERE present AND NOT duplicate AND profile=720 AND status='done'
                  AND sha=:sha AND brand=:brand AND artist=:artist AND instagram=:instagram""",order).fetchone()
            if match and not match['token']:
                export(db,order['sha'])
                made+=1
    for row in db.execute("""SELECT name,sha,token FROM watermarks JOIN files USING(sha)
            JOIN jobs USING(sha) WHERE present AND NOT duplicate AND profile=720 AND status='done'"""):
        require(all(re.fullmatch('[a-f0-9]{64}',row[k]) for k in ('sha','token')))
        suffix = 'mp4' if kind(row)==8 else 'webp'
        path = w.BASE/(row['sha']+'.'+row['token']+'.marked.'+suffix)
        with path.open('rb') as f:
            require(w.digest(f)==row['token'])
        count += 1
    return f'{count} copias marcadas verificadas por SHA-256 · {made} generadas por encargo'


def execute(db, agent):
    if agent == 1:
        return scan(db)
    if agent == 2:
        items = inventory(db)
        save('inventory.json',items)
        excluded=sum(r.get('state')=='excluded' for r in items)
        summary = f"{len(items)} archivos · {sum(r['bytes'] for r in items)} bytes · {excluded} excluidos"
    elif agent == 3:
        summary = metadata(db,list(eligible(db)))
    elif agent == 4:
        summary = classify(db,list(eligible(db)))
    elif agent == 5:
        summary = duplicates(db)
    elif agent == 6:
        rows = list(eligible(db))
        made = sum(thumbnail(row) for row in rows)
        summary = f'{len(rows)} miniaturas comprobadas · {made} generadas'
    elif agent in (7,8,9):
        result = optimize(db,agent)
        if isinstance(result,dict):
            return result
        summary = result
        if agent==7:
            from creative_media import process_signature_variants
            summary += ' · '+process_signature_variants()
    elif agent == 10:
        summary = dam(db)
    elif agent == 11:
        summary = visual(list(eligible(db)))
    elif agent == 13:
        summary = marks(db)
        from creative_media import process_watermark_candidates
        summary += ' · Creative Studio: '+process_watermark_candidates()
    else:
        raise ValueError('agent')
    if agent==11:
        return dict(summary=summary,blocked='Inferencia semántica pendiente de modelo visual autorizado.')
    return dict(summary=summary)


def main(agent):
    with w.acquire(), contextlib.closing(w.connect()) as db:
        db.row_factory = sqlite3.Row
        try:
            return execute(db, agent)
        finally:
            if db.total_changes:
                with contextlib.closing(sqlite3.connect(w.BASE/'backup.db')) as backup:
                    db.backup(backup)


if __name__ == '__main__':
    try:
        print(json.dumps(main(int(sys.argv[1])), ensure_ascii=False))
    except Exception as exc:
        print(json.dumps({'summary':f'Control multimedia fallido · {type(exc).__name__}'}))
        sys.exit(1)
