"""Read-only safety checks and local SQLite backups. No remote operations."""
from contextlib import closing
import datetime, fcntl, json, os, shutil, sqlite3, subprocess, sys, tempfile
from registry import BASE, PLUG, SPECS, connect
from pathlib import Path


def command(*args):
    return subprocess.check_output(args,timeout=30,stderr=subprocess.DEVNULL,text=True).strip()


def resources():
    values={s.split(':')[0]:int(s.split()[1])//1024 for s in Path('/proc/meminfo').read_text().splitlines()
            if s.split(':')[0] in ('MemAvailable','SwapTotal','SwapFree')}
    temps=[]
    for p in Path('/sys/class/thermal').glob('thermal_zone*/temp'):
        try:
            t=int(p.read_text())/1000
            if 0<t<150:
                temps.append(t)
        except (OSError,ValueError):
            pass
    free=shutil.disk_usage(BASE).free//2**20
    temp=max(temps,default=None)
    mem=values['MemAvailable']
    total=values['SwapTotal']
    used=total-values['SwapFree']
    reasons=[label for condition,label in [(mem<1500,'RAM'),(total and used>total*.9,'swap'),
             (free<6144,'disco'),(temp and temp>=85,'temperatura')] if condition]
    return dict(ram=mem,swap=used,total=total,disk=free,temp=temp),', '.join(reasons)


def permissions():
    paths=[BASE,PLUG,PLUG/'config.json',PLUG/'catalog.db',BASE/'queue.db',BASE/'operator.json']
    for p in paths:
        if (p.resolve()!=p or p.stat().st_mode & 0o077 or p.stat().st_uid!=os.getuid()
                or (p not in (BASE,PLUG) and (not p.is_file() or p.stat().st_nlink!=1))):
            raise PermissionError('permisos privados')

def security():
    permissions()
    if command('git','ls-files','.tbc-media') or command('git','branch','--show-current')!='tbc-plug-and-publish':
        raise PermissionError('estado Git')
    listeners=command('ss','-H','-ltn','sport = :4783').splitlines()
    if not listeners or not all(v.split()[3]=='127.0.0.1:4783' for v in listeners):
        raise PermissionError('listener')
    serve=command('tailscale','serve','status')
    if 'https://'+json.loads((PLUG/'config.json').read_text())['host'] not in serve:
        raise PermissionError('Serve host')
    if 'tailnet only' not in serve or '127.0.0.1:4783' not in serve or 'funnel on' in serve.lower():
        raise PermissionError('Serve')
    return 'Permisos privados, exclusión Git, loopback y Serve privado verificados'


def backup():
    dest=BASE/'backups'
    dest.mkdir(mode=0o700,exist_ok=True)
    if dest.is_symlink() or dest.stat().st_mode & 0o077:
        raise PermissionError()
    stamp=datetime.datetime.now().strftime('%Y%m%d')
    total=0
    for src in (PLUG/'catalog.db',BASE/'queue.db'):
        with tempfile.TemporaryDirectory(dir=dest) as folder:
            copy=Path(folder)/src.name
            with closing(sqlite3.connect(f'file:{src}?mode=ro',uri=True)) as live, closing(sqlite3.connect(copy)) as target:
                live.backup(target)
                if target.execute('PRAGMA integrity_check').fetchone()!=('ok',):
                    raise ValueError('backup')
                target.execute('PRAGMA journal_mode=DELETE')
            total+=copy.stat().st_size
            copy.replace(dest/(stamp+'-'+src.name))
    return f'Dos copias SQLite verificadas · {total} bytes'


def integrity():
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'plug'))
    import worker
    lock=worker.acquire()
    fd=worker.source()
    with closing(sqlite3.connect(f"file:{PLUG}/catalog.db?mode=ro",uri=True)) as db:
        managed=db.execute('PRAGMA user_version').fetchone()[0]>=4
        query='SELECT name,sha FROM files WHERE present'
        if managed:
            query+=" UNION SELECT name,sha FROM managed WHERE state='archived'"
        rows=db.execute(query).fetchall()
        if not rows:
            # Empty after deliberate removal is distinct from losing a mounted source.
            if not managed or not db.execute(
                    "SELECT 1 FROM managed WHERE state IN ('trash','deleted') LIMIT 1").fetchone():
                raise ValueError('empty inventory')
        for name,sha in rows:
            with worker.opened(fd,name) as f:
                if worker.digest(f)!=sha:
                    raise ValueError('integridad')
    os.close(fd)
    lock.close()
    command('systemctl','--user','is-active','tbc-plug.timer','tbc-control-center.service')
    return f'{len(rows)} SHA-256 cotejados con el catálogo · temporizador y panel activos'


def weekly():
    with closing(connect()) as db:
        count=db.execute('SELECT count(*) FROM agents').fetchone()[0]
        if count!=len(SPECS) or db.execute('PRAGMA integrity_check').fetchone()[0]!='ok':
            raise ValueError()
        failed=db.execute("SELECT count(*) FROM tasks WHERE state='failed' AND ended>unixepoch()-604800").fetchone()[0]
    security()
    command('git','diff','--check')
    return f'{count} agentes · cola y seguridad verificadas · {failed} fallos en siete días'


if __name__=='__main__':
    os.umask(0o077)
    print(json.dumps({'summary':{29:security,30:backup,31:integrity,32:weekly}[int(sys.argv[1])]()}))
