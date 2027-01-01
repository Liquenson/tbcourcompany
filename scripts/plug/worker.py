"""Private, single-writer catalogue. Run from the repository root."""
import argparse, collections, fcntl, hashlib, json, os, re, resource, shutil, sqlite3, stat, tempfile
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
    elif version > 6:
        raise ValueError('schema')
    if version < 5:
        db.executescript('''BEGIN IMMEDIATE;
            CREATE TABLE IF NOT EXISTS scan_fingerprint(
              name TEXT PRIMARY KEY,sha TEXT NOT NULL,device INTEGER NOT NULL,inode INTEGER NOT NULL,
              bytes INTEGER NOT NULL,mtime_ns INTEGER NOT NULL,ctime_ns INTEGER NOT NULL);
            CREATE INDEX IF NOT EXISTS scan_fingerprint_sha ON scan_fingerprint(sha);
            PRAGMA user_version=5;
            COMMIT;''')
    if version < 6:
        db.executescript('''BEGIN IMMEDIATE;
            CREATE TABLE IF NOT EXISTS creative_review_history(
              id INTEGER PRIMARY KEY, at INTEGER NOT NULL DEFAULT(unixepoch()),
              sha TEXT NOT NULL, decision TEXT NOT NULL CHECK(decision IN ('approved','pending')),
              variant TEXT NOT NULL, reviewer TEXT NOT NULL, note TEXT NOT NULL DEFAULT '');
            CREATE INDEX IF NOT EXISTS creative_review_sha ON creative_review_history(sha,id DESC);
            PRAGMA user_version=6;
            COMMIT;''')
    return db


def opened(root, name):
    parts = name.split('/')
    if (not name or name.startswith('/') or any(p in ('','.','..') for p in parts)
            or any('\\' in p or '\x00' in p for p in parts)):
        raise ValueError('path')
    parent = os.dup(root)
    try:
        for component in parts[:-1]:
            child = os.open(component, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW,
                            dir_fd=parent)
            os.close(parent)
            parent = child
        fd = os.open(parts[-1], os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK,
                     dir_fd=parent)
    finally:
        os.close(parent)
    s = os.fstat(fd)
    if not stat.S_ISREG(s.st_mode) or s.st_nlink != 1:
        os.close(fd)
        raise ValueError('unsafe source')
    return os.fdopen(fd,'rb')


def digest(f):
    f.seek(0)
    return hashlib.file_digest(f,'sha256').hexdigest()


def load_owner_policy():
    """Read the private owner declaration without treating it as external title evidence."""
    path=BASE/'owner-authorization.json'
    try:
        info=path.lstat()
    except FileNotFoundError:
        return None
    if (not stat.S_ISREG(info.st_mode) or stat.S_ISLNK(info.st_mode) or info.st_uid!=os.getuid()
            or info.st_nlink!=1 or info.st_mode&0o077):
        raise ValueError('unsafe owner authorization')
    fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
    try:
        current=os.fstat(fd)
        if (current.st_ino,current.st_dev,current.st_size)!=(info.st_ino,info.st_dev,info.st_size):
            raise ValueError('owner authorization changed')
        raw=os.read(fd,2*1024*1024+1)
        if len(raw)>2*1024*1024:
            raise ValueError('owner authorization too large')
    finally:
        os.close(fd)
    value=json.loads(raw)
    config=BASE/'config.json'
    ci=config.lstat()
    if (not stat.S_ISREG(ci.st_mode) or stat.S_ISLNK(ci.st_mode) or ci.st_uid!=os.getuid()
            or ci.st_nlink!=1 or ci.st_mode&0o077):
        raise ValueError('unsafe source configuration')
    source=json.loads(config.read_text(encoding='utf-8')).get('source')
    if (value.get('version')!=1 or value.get('declarantUid')!=os.getuid()
            or value.get('sourceRoot')!=source or not isinstance(source,str)
            or not os.path.isabs(source) or os.path.realpath(source)!=source
            or value.get('permanentForFutureOwnerAddedFiles') is not True
            or value.get('commercialLicensing') is not False or value.get('externalEvidence') is not None
            or value.get('scope')!='web-publication-of-owner-declared-material'):
        raise ValueError('owner authorization scope mismatch')
    statement=value.get('statement')
    if not isinstance(statement,str) or not statement or hashlib.sha256(statement.encode()).hexdigest()!=value.get('declarationId'):
        raise ValueError('owner declaration digest mismatch')
    items=value.get('items')
    if not isinstance(items,list):
        raise ValueError('owner declaration items invalid')
    seen=set()
    for item in items:
        sha=item.get('sourceSha256') if isinstance(item,dict) else None
        if (not isinstance(sha,str) or len(sha)!=64 or any(c not in '0123456789abcdef' for c in sha)
                or sha in seen or item.get('channel')!='web'
                or item.get('rights')!='approved-by-owner-declaration'
                or item.get('editorial')!='approved' or item.get('externalEvidence') is not None
                or item.get('commercialLicensing') is not False):
            raise ValueError('owner declaration row invalid')
        seen.add(sha)
    if value.get('sourceSha256s')!=sorted(seen):
        raise ValueError('owner declaration index mismatch')
    retired=value.get('retiredSourceSha256s',[])
    if (not isinstance(retired,list) or retired!=sorted(set(retired)) or
            any(not isinstance(sha,str) or not re.fullmatch(r'[a-f0-9]{64}',sha) for sha in retired)):
        raise ValueError('retired media index invalid')
    reinstatement=value.get('reinstatement',{})
    if reinstatement:
        hashes=reinstatement.get('sourceSha256s') if isinstance(reinstatement,dict) else None
        statement=reinstatement.get('statement') if isinstance(reinstatement,dict) else None
        if (not isinstance(hashes,list) or hashes!=sorted(set(hashes)) or not hashes or
                any(not isinstance(sha,str) or not re.fullmatch(r'[a-f0-9]{64}',sha) or sha not in retired for sha in hashes) or
                not isinstance(statement,str) or not statement or
                hashlib.sha256(statement.encode()).hexdigest()!=reinstatement.get('declarationId') or
                reinstatement.get('channel')!='web' or reinstatement.get('commercialLicensing') is not False or
                reinstatement.get('externalEvidence') is not None):
            raise ValueError('owner reinstatement invalid')
    return value


def save_owner_policy(value):
    path=BASE/'owner-authorization.json'
    current=path.lstat()
    if not stat.S_ISREG(current.st_mode) or stat.S_ISLNK(current.st_mode) or current.st_uid!=os.getuid() or current.st_mode&0o077:
        raise ValueError('unsafe owner authorization write')
    fd,name=tempfile.mkstemp(prefix='.owner-authorization-',suffix='.tmp',dir=BASE)
    try:
        os.fchmod(fd,0o600)
        payload=(json.dumps(value,ensure_ascii=False,indent=2)+'\n').encode()
        with os.fdopen(fd,'wb') as stream:
            stream.write(payload);stream.flush();os.fsync(stream.fileno())
        os.replace(name,path)
        dfd=os.open(BASE,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
        try:os.fsync(dfd)
        finally:os.close(dfd)
    finally:
        try:os.unlink(name)
        except FileNotFoundError:pass


def owner_authorized_hashes(policy):
    if not policy:
        return set()
    retired=set(policy.get('retiredSourceSha256s',[]))
    reinstated=set(policy.get('reinstatement',{}).get('sourceSha256s',[]))
    return (set(policy.get('sourceSha256s',[]))-retired)|reinstated


def apply_owner_policy(db, policy, found, owners, holds):
    """Record each owner-added SHA and approve rights/editorial while preserving privacy."""
    if not policy:
        return 0
    rows={item['sourceSha256']:item for item in policy['items']}
    retired=set(policy.get('retiredSourceSha256s',[]))
    reinstated=set(policy.get('reinstatement',{}).get('sourceSha256s',[]))
    declared=0
    for name,(sha,size) in found.items():
        if owners.get(name)!=policy['declarantUid'] or sha in holds or (sha in retired and sha not in reinstated):
            continue
        extension=Path(name).suffix.lower()
        if extension not in VIDEO|{'.png','.arw','.jpg','.jpeg','.webp'}:
            continue
        kind='video' if extension in VIDEO else 'photo'
        if sha not in rows:
            rows[sha]={'sourceSha256':sha,'type':kind,'bytes':size,'technicalStatus':'pending',
                'channel':'web','rights':'approved-by-owner-declaration','editorial':'approved',
                'externalEvidence':None,'commercialLicensing':False}
            declared+=1
        before=db.execute('SELECT rights,editorial,visibility FROM files WHERE sha=? AND present=1 AND duplicate=0',(sha,)).fetchone()
        if before and (before[0]!='approved' or before[1]!='approved'):
            db.execute("UPDATE files SET rights='approved',editorial='approved' WHERE sha=? AND present=1 AND duplicate=0",(sha,))
            db.execute("INSERT INTO audit(event,sha,detail) VALUES('owner-declaration-applied',?,?)",
                (sha,json.dumps({'declarationId':policy['declarationId'],'channel':'web',
                    'externalEvidence':False,'commercialLicensing':False,'editorial':'approved',
                    'visibilityPreserved':before[2],
                    'reinstatementId':policy.get('reinstatement',{}).get('declarationId') if sha in reinstated else None})))
        if sha in reinstated:
            db.execute("UPDATE jobs SET status='queued',meta=NULL WHERE sha=? AND profile=720 AND status='cancelled-test'",(sha,))
    if declared:
        policy['items']=sorted(rows.values(),key=lambda item:item['sourceSha256'])
        policy['sourceSha256s']=sorted(rows)
        save_owner_policy(policy)
    return declared


def scan(db, root, hd):
    from management import reconcile
    owner_policy=load_owner_policy()
    reconcile(db)
    states={(name,sha):state for name,sha,state in db.execute('SELECT name,sha,state FROM managed')}
    hidden={'archived','trash','deleted'}
    locked={sha for (_,sha),state in states.items() if state in hidden}
    reserved={name for (name,_),state in states.items() if state in ('archived','trash')}
    found = {}
    fingerprints={name:(sha,device,inode,size,mtime,ctime)
        for name,sha,device,inode,size,mtime,ctime in
        db.execute('SELECT name,sha,device,inode,bytes,mtime_ns,ctime_ns FROM scan_fingerprint')}
    observed={}
    owners={}
    allowed = VIDEO | {'.png','.arw','.jpg','.jpeg','.webp'}
    ignored = {'.ds_store','thumbs.db','desktop.ini'}
    def walk(directory, prefix=''):
        for entry in sorted(os.listdir(directory)):
            if entry == '.DS_Store' or entry.startswith('._') or entry.lower() in ignored:
                continue
            if any(0xD800 <= ord(char) <= 0xDFFF for char in entry):
                continue
            relative = f'{prefix}/{entry}' if prefix else entry
            st = os.stat(entry, dir_fd=directory, follow_symlinks=False)
            if stat.S_ISLNK(st.st_mode):
                continue
            if stat.S_ISDIR(st.st_mode):
                child = os.open(entry, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW,
                                dir_fd=directory)
                try:
                    yield from walk(child, relative)
                finally:
                    os.close(child)
            elif stat.S_ISREG(st.st_mode) and Path(entry).suffix.lower() in allowed:
                yield relative
    for name in walk(root):
        parts=name.split('/')
        parent=os.dup(root)
        try:
            for component in parts[:-1]:
                child=os.open(component,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=parent)
                os.close(parent); parent=child
            initial=os.stat(parts[-1],dir_fd=parent,follow_symlinks=False)
            if initial.st_nlink!=1:raise ValueError('unsafe source link')
            fingerprint=(initial.st_dev,initial.st_ino,initial.st_size,initial.st_mtime_ns,initial.st_ctime_ns)
            cached=fingerprints.get(name)
            if Path(name).suffix.lower()=='.arw':
                # AppleDouble companions can have an image extension without a `._` prefix.
                with opened(root,name) as f:
                    if f.read(4)==b'\x00\x05\x16\x07':continue
                    if cached and cached[1:]==fingerprint:
                        sha=cached[0]
                    else:
                        f.seek(0);before=os.fstat(f.fileno());sha=digest(f)
                        after=os.stat(parts[-1],dir_fd=parent,follow_symlinks=False)
                        if (before.st_dev,before.st_ino,before.st_size,before.st_mtime_ns,before.st_ctime_ns)!=(
                                after.st_dev,after.st_ino,after.st_size,after.st_mtime_ns,after.st_ctime_ns):
                            raise ValueError('unstable source')
            elif cached and cached[1:]==fingerprint:
                sha=cached[0]
            else:
                with opened(root,name) as f:
                    before=os.fstat(f.fileno());sha=digest(f)
                    after=os.stat(parts[-1],dir_fd=parent,follow_symlinks=False)
                    if (before.st_dev,before.st_ino,before.st_size,before.st_mtime_ns,before.st_ctime_ns)!=(
                            after.st_dev,after.st_ino,after.st_size,after.st_mtime_ns,after.st_ctime_ns):
                        raise ValueError('unstable source')
            final=os.stat(parts[-1],dir_fd=parent,follow_symlinks=False)
            if ((final.st_dev,final.st_ino,final.st_size,final.st_mtime_ns,final.st_ctime_ns)!=fingerprint
                    or final.st_uid!=initial.st_uid):
                raise ValueError('unstable source')
            observed[name]=(sha,*fingerprint)
            owners[name]=final.st_uid
            size=initial.st_size
        finally:
            os.close(parent)
        state=states.get((name,sha))
        if state in hidden or name in reserved or (state is None and sha in locked):
            continue
        found[name] = sha,size
    if not found and (not locked or db.execute('SELECT 1 FROM files WHERE present').fetchone()):
        raise ValueError('empty source')
    counts = collections.Counter(v[0] for v in found.values())
    old = dict(db.execute('select name,sha from files where present'))
    with db:
        db.execute('update files set present=0')
        # A failed validation is a quarantine state, not a transient interruption.
        db.execute("update jobs set status='queued' where status='running'")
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
                    db.execute("update jobs set status='queued' where sha=? and profile=? AND status!='error'",(sha,p))
        apply_owner_policy(db,owner_policy,found,owners,holds)
        if old or any((name,sha) not in states for name,(sha,_) in found.items()):
            db.execute('UPDATE management_control SET revision=revision+1')
        for sha in old.values():
            db.execute("insert into audit(event,sha) values('removed',?)",(sha,))
        db.execute('DELETE FROM scan_fingerprint')
        db.executemany('INSERT INTO scan_fingerprint(name,sha,device,inode,bytes,mtime_ns,ctime_ns) VALUES(?,?,?,?,?,?,?)',
                       [(name,*values) for name,values in observed.items()])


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
    else:
        w,h = meta['ImageWidth'],meta['ImageHeight']
        if meta.get('Orientation',1) in (5,6,7,8):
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
