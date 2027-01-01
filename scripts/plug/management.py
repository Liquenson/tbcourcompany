"""Private state transitions. Trusted caller holds dispatch.lock then plug/lock."""
from contextlib import closing, ExitStack
from pathlib import Path
import ctypes, fcntl, hashlib, json, os, re, secrets, sqlite3, stat, sys, time
import worker as w

ALLOWED = {'exclude':('active',), 'archive':('active','excluded'),
           'trash':('active','excluded','archived'), 'restore':('excluded','archived','trash'),
           'prepare':('trash',), 'delete':('trash',)}
HEX = re.compile('[0-9a-f]{32}')
STATES = ('active','excluded','archived','trash','deleted')


def migrate(db):
    db.executescript("""
    BEGIN IMMEDIATE;
    CREATE TABLE managed(
      name TEXT NOT NULL, sha TEXT NOT NULL, uid TEXT NOT NULL UNIQUE,
      bytes INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'active'
        CHECK(state IN ('active','excluded','archived','trash','deleted')),
      location TEXT NOT NULL DEFAULT 'source', snapshot TEXT,
      archived_from TEXT, trashed_from TEXT, trashed_at INTEGER, deleted_at INTEGER,
      changed INTEGER NOT NULL DEFAULT(unixepoch()), PRIMARY KEY(name,sha));
    CREATE INDEX managed_hash ON managed(sha,state);
    CREATE TABLE management_log(at INTEGER DEFAULT(unixepoch()), actor TEXT DEFAULT 'operator',
      action TEXT, uid TEXT, previous TEXT, result TEXT);
    CREATE TABLE management_control(singleton INTEGER PRIMARY KEY CHECK(singleton=1),
      revision INTEGER DEFAULT 0, dirty INTEGER DEFAULT 0);
    INSERT INTO management_control(singleton) VALUES(1);
    CREATE TABLE management_intent(uid TEXT PRIMARY KEY, action TEXT, destination TEXT);
    CREATE TABLE management_confirm(token TEXT PRIMARY KEY, selection TEXT, revision INTEGER,
                                     phrase TEXT, expires INTEGER);
    INSERT INTO managed(name,sha,uid,bytes)
      SELECT name,sha,lower(hex(randomblob(16))),bytes FROM files WHERE present;
    CREATE VIEW collection_items AS
      SELECT m.uid,m.sha,m.name,m.bytes,m.state,json_extract(j.meta,'$.shape') AS shape
      FROM managed m JOIN files f USING(name,sha) LEFT JOIN jobs j ON m.sha=j.sha AND j.profile=720
      WHERE f.present AND m.state IN ('active','excluded');
    PRAGMA user_version=4;
    COMMIT;
    """)


class Refused(Exception):
    pass


def require(ok, message='Operación no permitida. Actualiza la biblioteca.'):
    if not ok:
        raise Refused(message)


def private_path(p):
    require(p.resolve(strict=True)==p and p.stat().st_uid==os.getuid() and not p.stat().st_mode & 0o077)
    if not p.is_dir():
        require(p.is_file() and p.stat().st_nlink==1)


def roots(stack):
    config=w.BASE/'config.json'
    private_path(config)
    source=Path(json.loads(config.read_text())['source'])
    require(source==Path.home()/'Documentos/TBCOURCOMPANY_MEDIA')
    trash=source.parent/'TBCOURCOMPANY_TRASH'
    result=[]
    for p in (source,trash):
        private_path(p)
        fd=os.open(p,os.O_DIRECTORY|os.O_NOFOLLOW)
        stack.callback(os.close,fd)
        result.append(fd)
    require(os.fstat(result[0]).st_dev==os.fstat(result[1]).st_dev)
    return result


def exists(fd,name):
    try:
        os.stat(name,dir_fd=fd,follow_symlinks=False)
        return True
    except FileNotFoundError:
        return False


def check(fd,name,sha):
    with w.opened(fd,name) as f:
        before=os.fstat(f.fileno())
        require(w.digest(f)==sha,'El contenido cambió. Se requiere un nuevo escaneo.')
        same(fd,name,before)
        return before


def same(fd,name,expected):
    now=os.stat(name,dir_fd=fd,follow_symlinks=False)
    require(stat.S_ISREG(now.st_mode) and now.st_nlink==1 and
            (now.st_dev,now.st_ino,now.st_size,now.st_ctime_ns)==
            (expected.st_dev,expected.st_ino,expected.st_size,expected.st_ctime_ns))


def move(src,name,dst,target,original):
    # Linux RENAME_NOREPLACE prevents a concurrent destination from being replaced.
    same(src,name,original)
    rename=ctypes.CDLL(None,use_errno=True).renameat2
    rename.argtypes=(ctypes.c_int,ctypes.c_char_p,ctypes.c_int,ctypes.c_char_p,ctypes.c_uint)
    rename.restype=ctypes.c_int
    if rename(src,os.fsencode(name),dst,os.fsencode(target),1):
        raise Refused('No se pudo mover sin sobrescribir. Revisa el destino.')
    os.fsync(src)
    os.fsync(dst)
    require(os.path.samestat(original,os.stat(target,dir_fd=dst,follow_symlinks=False)))


def location(row,state,dirs,stack):
    require(HEX.fullmatch(row['uid']) and re.fullmatch('[a-f0-9]{64}',row['sha']))
    if state=='trash':
        return dirs[1],row['uid']+'.media'
    parts=row['name'].split('/')
    require(bool(parts) and all(p not in ('','.','..') and '\\' not in p and '\x00' not in p for p in parts))
    parent=os.dup(dirs[0])
    try:
        for component in parts[:-1]:
            child=os.open(component,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=parent)
            os.close(parent)
            parent=child
    except Exception:
        os.close(parent)
        raise
    stack.callback(os.close,parent)
    return parent,parts[-1]


def same_directory(left,right):
    return os.path.samestat(os.fstat(left),os.fstat(right))


def snapshot(db,row):
    item=db.execute("""SELECT f.visibility,f.rights,f.editorial,f.duplicate,j.meta,
       a.brand,a.artist,a.instagram FROM files f JOIN attribution a USING(sha)
       LEFT JOIN jobs j ON j.sha=f.sha AND j.profile=720
       WHERE f.name=? AND f.sha=?""",(row['name'],row['sha'])).fetchone()
    require(item is not None)
    value=dict(item)
    value['meta']=json.loads(value['meta'] or '{}')
    return json.dumps(value,ensure_ascii=False)


def destination(row,action):
    require(row['state'] in ALLOWED[action])
    if action=='restore':
        return {'archived':row['archived_from'],'trash':row['trashed_from'],'excluded':'active'}[row['state']]
    return {'exclude':'excluded','archive':'archived','trash':'trash','delete':'deleted','prepare':'trash'}[action]


def record(db,action,row,result):
    db.execute('INSERT INTO management_log(action,uid,previous,result) VALUES(?,?,?,?)',
               (action,row['uid'],row['state'],result))


def finalize(db,row,action,target):
    now=int(time.time())
    with db:
        db.execute("""UPDATE managed SET state=?,location=?,changed=?,
          archived_from=CASE WHEN ?='archive' THEN state ELSE archived_from END,
          trashed_from=CASE WHEN ?='trash' THEN state ELSE trashed_from END,
          trashed_at=CASE WHEN ?='trash' THEN ? ELSE trashed_at END,
          deleted_at=CASE WHEN ?='delete' THEN ? ELSE deleted_at END WHERE uid=?""",
          (target,{'trash':'trash','deleted':'none'}.get(target,'source'),now,
           action,action,action,now,action,now,row['uid']))
        db.execute("""UPDATE files SET present=?,visibility='private',editorial='pending'
                      WHERE name=? AND sha=?""",
                   (target in ('active','excluded'),row['name'],row['sha']))
        db.execute('DELETE FROM management_intent WHERE uid=?',(row['uid'],))
        db.execute('UPDATE management_control SET dirty=1,revision=revision+1')
        record(db,action,row,target)


def recover(db):
    pending=db.execute('SELECT uid,action,destination FROM management_intent').fetchall()
    if not pending:
        return
    with ExitStack() as stack:
        dirs=roots(stack)
        for uid,action,target in pending:
            row=db.execute('SELECT * FROM managed WHERE uid=?',(uid,)).fetchone()
            src,name=location(row,row['state'],dirs,stack)
            dst,other=location(row,target,dirs,stack)
            if exists(src,name):
                # Never continue a deletion automatically. A fresh confirmation is required.
                check(src,name,row['sha'])
                with db:
                    db.execute('DELETE FROM management_intent WHERE uid=?',(uid,))
                    record(db,action,row,'cancelled')
            else:
                if target!='deleted':
                    check(dst,other,row['sha'])
                finalize(db,row,action,target)


def purge_cache(db):
    for (sha,) in db.execute("""SELECT DISTINCT sha FROM managed m WHERE state='deleted'
         AND NOT EXISTS(SELECT 1 FROM managed other WHERE other.sha=m.sha AND other.state!='deleted')"""):
        require(re.fullmatch('[0-9a-f]{64}',sha))
        pattern=re.compile(sha+r'\.(?:thumb\.webp|photo\.webp|720\.mp4|1080\.mp4|[0-9a-f]{64}\.marked\.(?:webp|mp4))')
        for p in w.BASE.glob(sha+'.*'):
            if pattern.fullmatch(p.name):
                require(p.is_file() and not p.is_symlink() and p.stat().st_nlink==1)
                p.unlink()
        with db:
            db.execute('DELETE FROM watermarks WHERE sha=?',(sha,))


def invalidate(db):
    # Revoke stale requests. Restoring a file never reapproves a publication.
    restricted={r[0] for r in db.execute("SELECT sha FROM managed WHERE state!='active'")}
    path=w.BASE.parent/'social-requests.json'
    if path.exists() or path.is_symlink():
        private_path(path)
        requests=json.loads(path.read_text())
        require(isinstance(requests,list))
        dirty=False
        for request in requests:
            if request.get('sha256') in restricted:
                request.update(approved=False,managementStatus='cancelled')
                dirty=True
        if dirty:
            tmp=path.with_name(secrets.token_hex(16)+'.tmp')
            with tmp.open('x') as out:
                json.dump(requests,out)
                out.flush()
                os.fsync(out.fileno())
            tmp.replace(path)


def refresh(db):
    if not db.execute('SELECT dirty FROM management_control').fetchone()[0]:
        return
    invalidate(db)
    purge_cache(db)
    queue=w.BASE.parent/'agents/queue.db'
    private_path(queue)
    with closing(sqlite3.connect(queue)) as q, q:
        q.executemany("""INSERT OR IGNORE INTO tasks(agent,reason)
          SELECT id,'gestión multimedia' FROM agents WHERE id=? AND mode!='detenido'""",
          [(n,) for n in [*range(2,25),27,28]])
    with db:
        db.execute('UPDATE management_control SET dirty=0')


def reconcile(db):
    old=db.row_factory
    db.row_factory=sqlite3.Row
    try:
        recover(db)
        refresh(db)
    finally:
        db.row_factory=old


def perform(db,request):
    action=request['action']
    ids=request['ids']
    require(action in ALLOWED and isinstance(ids,list) and 0<len(ids)<=1000)
    require(all(isinstance(i,str) and HEX.fullmatch(i) for i in ids) and len(ids)==len(set(ids)))
    selection=json.dumps(sorted(ids))
    rev=db.execute('SELECT revision FROM management_control').fetchone()[0]
    require(request['revision']==rev)
    rows=[]
    for uid in ids:
        row=db.execute("""SELECT m.* FROM managed m JOIN files f USING(name,sha)
          WHERE uid=? AND (f.present OR m.state IN ('archived','trash'))""",(uid,)).fetchone()
        require(row is not None)
        target=destination(row,action)
        require(target in STATES)
        rows.append((row,target))
    if action=='prepare':
        ticket=secrets.token_hex(32)
        phrase='ELIMINAR '+str(secrets.randbelow(900000)+100000)
        with db:
            db.execute('DELETE FROM management_confirm WHERE expires<=unixepoch()')
            db.execute('INSERT INTO management_confirm VALUES(?,?,?,?,unixepoch()+180)',
                       (ticket,selection,rev,phrase))
            for row,_ in rows:
                record(db,action,row,'requested')
        return dict(ok=True,challenge=ticket,phrase=phrase,message='Confirma la eliminación definitiva.')
    if action=='delete':
        with db:
            permit=db.execute("""DELETE FROM management_confirm WHERE token=? AND selection=?
                   AND revision=? AND phrase=? AND expires>unixepoch()""",
                   (request.get('challenge'),selection,rev,request.get('phrase')))
            require(permit.rowcount==1,'Confirmación incorrecta o caducada.')
    with ExitStack() as stack:
        dirs=roots(stack)
        plan=[]
        for row,target in rows:
            src,name=location(row,row['state'],dirs,stack)
            dst,other=location(row,target,dirs,stack)
            different=not same_directory(src,dst)
            if different and target!='deleted':
                require(not exists(dst,other),'Ya existe un archivo en el destino. No se sobrescribió.')
            st=check(src,name,row['sha'])
            plan.append((row,target,src,name,dst,other,st,different))
        for row,target,src,name,dst,other,st,different in plan:
            with db:
                db.execute('UPDATE managed SET snapshot=coalesce(snapshot,?) WHERE uid=?',
                           (snapshot(db,row),row['uid']))
                db.execute('INSERT INTO management_intent VALUES(?,?,?)',(row['uid'],action,target))
                record(db,action,row,'started')
            same(src,name,st)
            if target=='deleted':
                require(action=='delete' and src==dirs[1])
                os.unlink(name,dir_fd=src)
                os.fsync(src)
            elif different:
                move(src,name,dst,other,st)
            finalize(db,row,action,target)
    return dict(ok=True,message=f'Operación completada · {len(ids)} archivos.')


def handle(request):
    os.umask(0o077)
    folder=w.BASE.parent/'agents'
    private_path(folder)
    fd=os.open(folder/'dispatch.lock',os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW,0o600)
    with os.fdopen(fd,'r+b') as dispatch:
        fcntl.flock(dispatch,fcntl.LOCK_EX|fcntl.LOCK_NB)
        with w.acquire(), closing(w.connect()) as db:
            db.row_factory=sqlite3.Row
            reconcile(db)
            try:
                return perform(db,request)
            except Exception:
                with db:
                    db.execute("INSERT INTO management_log(action,result) VALUES('request','rejected')")
                raise
            finally:
                refresh(db)
                with closing(sqlite3.connect(w.BASE/'backup.db')) as copy:
                    db.backup(copy)


if __name__=='__main__':
    try:
        print(json.dumps(handle(json.load(sys.stdin))))
    except Refused as e:
        print(json.dumps(dict(ok=False,message=str(e))))
    except BlockingIOError:
        print(json.dumps(dict(ok=False,message='Hay una tarea en curso. Espera a que termine y vuelve a intentarlo.')))
    except Exception:
        print(json.dumps(dict(ok=False,message='Operación interrumpida. Revisa el estado antes de reintentar.')))
