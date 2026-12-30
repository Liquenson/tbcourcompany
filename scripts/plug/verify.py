"""Offline checks for the private catalogue and its latest backup."""
from worker import BASE, VIDEO
from pathlib import Path
import collections, json, sqlite3, subprocess


def probe(path):
    return json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams',
        '-show_format','-of','json',path],timeout=60))


def verify():
    db = sqlite3.connect(f'file:{BASE}/catalog.db?mode=ro',uri=True)
    backup = sqlite3.connect(f'file:{BASE}/backup.db?mode=ro',uri=True)
    restored = sqlite3.connect(':memory:')
    backup.backup(restored)
    for connection in (db,backup,restored):
        assert connection.execute('pragma integrity_check').fetchone()==('ok',)
    tables=['jobs','files','audit','holds','credits','watermarks']
    if db.execute('pragma user_version').fetchone()[0]>=4:
        tables.append('managed')
    for table in tables:
        query = 'select * from '+table+' order by rowid'
        assert db.execute(query).fetchall()==backup.execute(query).fetchall()==restored.execute(query).fetchall()
    counts = collections.Counter()
    sizes = collections.Counter()
    for name,sha,size,dup,vis,rights,editor,p,status,meta in db.execute("""
        select name,sha,bytes,duplicate,visibility,rights,editorial,profile,status,meta
        from files join jobs using(sha) where present"""):
        assert (vis,rights,editor)==('private','pending','pending')
        if dup:
            counts['blocked']+=1
            continue
        assert status=='done'
        m=json.loads(meta)
        video=Path(name).suffix.lower() in VIDEO
        if p==720:
            counts[m['FileType']+' '+m['shape']]+=1
            sizes['source']+=size
        outputs = [(f'.{p}.mp4',p*16//9)] if video else [('.photo.webp',1920)]
        if p==720:
            outputs.append(('.thumb.webp',480))
        for suffix,limit in outputs:
            path=BASE/(sha+suffix)
            assert not path.is_symlink()
            sizes[suffix]+=path.stat().st_size
            info=probe(path)
            streams=info['streams']
            v=streams[0]
            w,h=v['width'],v['height']
            assert max(w,h)<=limit and w<=m['w'] and h<=m['h']
            assert abs(w/h-m['w']/m['h'])<0.015
            if suffix.endswith('mp4'):
                assert min(w,h)<=p and v['codec_name']=='h264' and v['pix_fmt']=='yuv420p'
                assert all(a['codec_name']=='aac' for a in streams[1:])
                counts['AAC']+=int(len(streams)>1)
                assert abs(float(info['format']['duration'])-m['duration'])<0.5
            else:
                assert v['codec_name']=='webp'
    print(dict(counts),dict(sizes))
    print(db.execute("select detail from audit where event='scan' order by rowid desc limit 3").fetchall())


if __name__=='__main__':
    verify()
