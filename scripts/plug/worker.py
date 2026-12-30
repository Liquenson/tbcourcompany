"""Private, single-writer catalogue. Run from the repository root."""
import argparse, collections, fcntl, hashlib, json, os, resource, shutil, sqlite3, stat
import subprocess, sys, time
from pathlib import Path

BASE = Path.cwd()/'.tbc-media/plug'
VIDEO = {'.mp4', '.mov'}
MiB = 1024**2


def orientation(w, h):
    if w == h:
        return 'cuadrado'
    if w >= h*2:
        return 'panorámico'
    return 'vertical' if h > w else 'horizontal'


def connect():
    db = sqlite3.connect(BASE/'catalog.db')
    version = db.execute('pragma user_version').fetchone()[0]
    if version == 0:
        db.executescript("""
        BEGIN IMMEDIATE;
        CREATE TABLE files(name TEXT PRIMARY KEY, sha TEXT NOT NULL, bytes INTEGER,
          present INTEGER, duplicate INTEGER, visibility TEXT DEFAULT 'private',
          rights TEXT DEFAULT 'pending', editorial TEXT DEFAULT 'pending');
        CREATE INDEX content ON files(sha,present);
        CREATE TABLE jobs(sha TEXT, profile INTEGER, status TEXT, meta TEXT,
          PRIMARY KEY(sha,profile));
        CREATE INDEX queue ON jobs(status,profile);
        CREATE TABLE audit(at INTEGER DEFAULT(unixepoch()), event TEXT, sha TEXT, detail TEXT);
        PRAGMA user_version=1;
        COMMIT;
        """)
    if version < 2:
        db.executescript('''BEGIN IMMEDIATE;
            CREATE TABLE holds(sha TEXT PRIMARY KEY);
            INSERT OR IGNORE INTO holds SELECT sha FROM files WHERE duplicate;
            PRAGMA user_version=2;
            COMMIT;''')
    if version < 3:
        db.executescript('''BEGIN IMMEDIATE;
            CREATE TABLE credits(scope TEXT PRIMARY KEY,brand TEXT NOT NULL,
                artist TEXT NOT NULL,instagram TEXT NOT NULL);
            CREATE TABLE watermarks(sha TEXT PRIMARY KEY,token TEXT NOT NULL);
            CREATE VIEW attribution AS
                SELECT DISTINCT f.sha,coalesce(c.brand,d.brand) AS brand,
                coalesce(c.artist,d.artist) AS artist,coalesce(c.instagram,d.instagram) AS instagram,
                w.token FROM files f JOIN credits d ON d.scope='default'
                LEFT JOIN credits c ON c.scope=f.sha LEFT JOIN watermarks w ON w.sha=f.sha;
            CREATE TRIGGER invalidate_credit AFTER UPDATE ON credits BEGIN
                DELETE FROM watermarks WHERE sha=new.scope OR
                (new.scope='default' AND sha NOT IN (SELECT scope FROM credits));
            END;
            CREATE TRIGGER new_credit AFTER INSERT ON credits BEGIN
                DELETE FROM watermarks WHERE sha=new.scope;
            END;
            CREATE TRIGGER removed_credit AFTER DELETE ON credits BEGIN
                DELETE FROM watermarks WHERE sha=old.scope;
            END;
            PRAGMA user_version=3;''')
        with db:
            defaults=json.loads(Path(__file__).with_name('identity.json').read_text())
            db.execute("INSERT INTO credits VALUES('default',:brand,:artist,:instagram)",defaults)
    if version < 4:
        from management import migrate
        migrate(db)
    elif version != 4:
        raise ValueError('schema')
    return db


def opened(root, name):
    if Path(name).name != name or name in ('.','..'):
        raise ValueError('path')
    fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=root)
    s = os.fstat(fd)
    if not stat.S_ISREG(s.st_mode) or s.st_nlink != 1:
        os.close(fd)
        raise ValueError('unsafe source')
    return os.fdopen(fd,'rb')


def digest(f):
    f.seek(0)
    return hashlib.file_digest(f,'sha256').hexdigest()


def scan(db, root, hd):
    from management import reconcile
    reconcile(db)
    states={(name,sha):state for name,sha,state in db.execute('SELECT name,sha,state FROM managed')}
    hidden={'archived','trash','deleted'}
    locked={sha for (_,sha),state in states.items() if state in hidden}
    reserved={name for (name,_),state in states.items() if state in ('archived','trash')}
    found = {}
    for name in sorted(os.listdir(root)):
        ext = Path(name).suffix.lower()
        if ext not in VIDEO | {'.png','.arw','.jpg','.jpeg','.webp'}:
            continue
        with opened(root,name) as f:
            before = os.fstat(f.fileno())
            sha = digest(f)
            after = os.stat(name,dir_fd=root,follow_symlinks=False)
            if (before.st_dev,before.st_ino,before.st_ctime_ns,before.st_size)!=(
                    after.st_dev,after.st_ino,after.st_ctime_ns,after.st_size):
                raise ValueError('unstable source')
            state=states.get((name,sha))
            if state in hidden or name in reserved or (state is None and sha in locked):
                continue
            found[name] = sha,before.st_size
    if not found and (not locked or db.execute('SELECT 1 FROM files WHERE present').fetchone()):
        raise ValueError('empty source')
    counts = collections.Counter(v[0] for v in found.values())
    old = dict(db.execute('select name,sha from files where present'))
    with db:
        db.execute('update files set present=0')
        db.execute("update jobs set status='queued' where status in ('running','error')")
        db.executemany('insert or ignore into holds values(?)',
                       [(sha,) for sha,n in counts.items() if n>1])
        holds = {row[0] for row in db.execute('select sha from holds')}
        for name,(sha,size) in found.items():
            db.execute('''INSERT OR IGNORE INTO managed(name,sha,uid,bytes,state)
                VALUES(?,?,lower(hex(randomblob(16))),?,?)''',(name,sha,size,
                'excluded' if any(s==sha and v=='excluded' for (_,s),v in states.items()) else 'active'))
            previous = old.pop(name,None)
            if previous != sha:
                db.execute('insert into audit(event,sha,detail) values(?,?,?)',
                           ('changed' if previous else 'new',sha,previous))
            if previous == sha:
                db.execute('update files set present=1,bytes=?,duplicate=? where name=?',
                           (size,sha in holds,name))
            else:
                db.execute('insert or replace into files(name,sha,bytes,present,duplicate) values(?,?,?,1,?)',
                           (name,sha,size,sha in holds))
            profiles = [720,1080] if hd in ('all',sha) and Path(name).suffix.lower() in VIDEO else [720]
            for p in profiles:
                db.execute("insert or ignore into jobs values(?,?,'queued',null)",(sha,p))
                if not complete(sha,p,Path(name).suffix.lower() in VIDEO):
                    db.execute("update jobs set status='queued' where sha=? and profile=?",(sha,p))
        if old or any((name,sha) not in states for name,(sha,_) in found.items()):
            db.execute('UPDATE management_control SET revision=revision+1')
        for sha in old.values():
            db.execute("insert into audit(event,sha) values('removed',?)",(sha,))


def complete(sha,p,video):
    return all((BASE/(sha+s)).is_file() and not (BASE/(sha+s)).is_symlink()
               for s in (['.thumb.webp',f'.{p}.mp4' if video else '.photo.webp']))


def run(*args, fd, data=None):
    return subprocess.run(args, input=data, pass_fds=(fd,), stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE, timeout=1800, check=True).stdout


def metadata(f, name):
    fd = f.fileno()
    src = f'/proc/self/fd/{fd}'
    ext = Path(name).suffix.lower()
    meta = json.loads(run('exiftool','-json','-n',src,fd=fd))[0]
    w,h = meta['ImageWidth'],meta['ImageHeight']
    video = ext in VIDEO
    if video:
        probe = json.loads(run('ffprobe','-v','error','-protocol_whitelist','file','-f','mov',
                               '-show_streams','-show_format','-of','json',src,fd=fd))
        v = next(s for s in probe['streams'] if s['codec_type']=='video')
        w,h = v['width'],v['height']
        angle = next((s['rotation'] for s in v.get('side_data_list',[]) if 'rotation' in s),0)
        if angle % 180:
            w,h = h,w
        meta.update(codec=v['codec_name'],duration=float(probe['format']['duration']),rotation=angle)
    elif meta.get('Orientation',1) in (5,6,7,8):
        w,h = h,w
    meta.update(w=w,h=h,shape=orientation(w,h))
    return meta


def image_input(src, ext, meta, fd):
    if meta['FileType'] not in ('JPEG','WEBP','PNG','ARW'):
        raise ValueError('unsupported image')
    raw = None
    if ext == '.arw':
        raw = run('exiftool','-b','-JpgFromRaw',src,fd=fd) or run('exiftool','-b','-PreviewImage',src,fd=fd)
        if not raw:
            raise ValueError('raw preview')
        src = 'jpeg:-'
    if raw is None:
        src = meta['FileType'].lower()+':'+src
    return src,raw


def derive(f, name, sha, p):
    fd = f.fileno()
    src = f'/proc/self/fd/{fd}'
    ext = Path(name).suffix.lower()
    meta = metadata(f,name)
    w,h = meta['w'],meta['h']
    video = ext in VIDEO
    tmp = BASE/('work.mp4' if video else 'work.webp')
    thumb = BASE/'work.thumb.webp'
    for target in (tmp,thumb):
        if target.is_symlink() or (target.exists() and target.stat().st_nlink!=1):
            raise ValueError('unsafe temporary')
    if video:
        a,b = (p,p*16//9) if h>w else (p*16//9,p)
        scale = f"scale='min(iw,{a})':'min(ih,{b})':force_original_aspect_ratio=decrease:force_divisible_by=2"
        ff = ['ffmpeg','-nostdin','-v','error','-y','-filter_threads','2','-threads','2']
        run(*ff,'-protocol_whitelist','file','-f','mov','-i',src,'-map','0:v:0','-map','0:a:0?',
            '-map_metadata','-1','-map_chapters','-1','-vf',scale,'-c:v','libx264','-threads','2',
            '-preset','veryfast','-crf','24','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',tmp,fd=fd)
        run(*ff,'-i',tmp,'-frames:v','1','-vf',
            "scale='min(iw,480)':'min(ih,480)':force_original_aspect_ratio=decrease",thumb,fd=fd)
        suffix = f'.{p}.mp4'
    else:
        src,raw = image_input(src,ext,meta,fd)
        run('convert',src,'-auto-orient','-strip','-resize','1920x1920>','-quality','85',
            '-write',tmp,'-resize','480x480>',thumb,fd=fd,data=raw)
        suffix = '.photo.webp'
    if not tmp.is_file() or not thumb.is_file() or not tmp.stat().st_size or not thumb.stat().st_size:
        raise ValueError('empty output')
    if digest(f)!=sha:
        raise ValueError('source changed')
    tmp.replace(BASE/(sha+suffix))
    thumb.replace(BASE/(sha+'.thumb.webp'))
    return json.dumps(meta)


def acquire():
    os.umask(0o077)
    if BASE.resolve()!=BASE or BASE.stat().st_mode & 0o077:
        raise ValueError('private directory')
    if (BASE/'lock').is_symlink():
        raise ValueError('unsafe lock')
    lock = (BASE/'lock').open('a')
    fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    resource.setrlimit(resource.RLIMIT_FSIZE,(2048*MiB,)*2)
    resource.setrlimit(resource.RLIMIT_AS,(3072*MiB,)*2)
    os.environ.update(MAGICK_THREAD_LIMIT='2',MAGICK_DISK_LIMIT='1GiB',MAGICK_TEMPORARY_PATH=str(BASE))
    for item in BASE.iterdir():
        if item.is_symlink() or (item.is_file() and item.stat().st_nlink!=1):
            raise ValueError('unsafe state')
    return lock


def source():
    path = Path(json.loads((BASE/'config.json').read_text())['source'])
    if path.resolve(strict=True)!=path or path.is_relative_to(Path.cwd()) or BASE.is_relative_to(path):
        raise ValueError('source link')
    return os.open(path,os.O_DIRECTORY|os.O_NOFOLLOW)


def main():
    lock = acquire()
    start = time.monotonic()
    root = source()
    db = connect()
    parser = argparse.ArgumentParser()
    parser.add_argument('--1080',dest='hd',nargs='?',const='all')
    scan(db,root,parser.parse_args().hd)
    jobs = db.execute("""select name,sha,profile from files join jobs using(sha)
        where present and not duplicate and status='queued' order by bytes""").fetchall()
    errors = 0
    for name,sha,p in jobs:
        if shutil.disk_usage(BASE).free < 6*1024*MiB or sum(x.stat().st_size for x in BASE.iterdir())>18*1024*MiB:
            raise OSError('storage limit')
        with db:
            db.execute("update jobs set status='running' where sha=? and profile=?",(sha,p))
        try:
            with opened(root,name) as f:
                meta = derive(f,name,sha,p)
            status = 'done'
        except Exception as e:
            errors += 1
            status,meta = 'error',None
            print(type(e).__name__, getattr(e,'cmd',[''])[0],flush=True)
        with db:
            db.execute('update jobs set status=?,meta=? where sha=? and profile=?',(status,meta,sha,p))
            db.execute('insert into audit(event,sha,detail) values(?,?,?)',(status,sha,str(p)))
        print(status,p,round(time.monotonic()-start,1),flush=True)
    with db:
        db.execute("insert into audit(event,detail) values('scan',?)",(json.dumps(dict(
            seconds=round(time.monotonic()-start,2),jobs=len(jobs),errors=errors,
            peak_child_kib=resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss)),))
    with sqlite3.connect(BASE/'backup.db') as backup:
        db.backup(backup)
    return bool(errors)


if __name__ == '__main__':
    sys.exit(main())
