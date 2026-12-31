"""Read-only safety checks and local SQLite backups. No remote operations."""
from contextlib import closing
import datetime, fcntl, json, os, shutil, sqlite3, subprocess, sys, tempfile
from registry import BASE, PLUG, SPECS, connect
from pathlib import Path
from time import monotonic

_last_swap_sample=None


def psi_avg10(path,kind):
    try:
        line=next(v for v in Path(path).read_text().splitlines() if v.startswith(kind+' '))
        return float(next(v.split('=',1)[1] for v in line.split() if v.startswith('avg10=')))
    except (OSError,StopIteration,ValueError):
        return 0.0


def swap_activity():
    """Return sampled swap-in/out MiB/s; the first sample only establishes a baseline."""
    global _last_swap_sample
    counters={}
    try:
        for line in Path('/proc/vmstat').read_text().splitlines():
            key,_,value=line.partition(' ')
            if key in ('pswpin','pswpout'):counters[key]=int(value)
    except (OSError,ValueError):
        return 0.0,0.0
    now=monotonic(); current=(now,counters.get('pswpin',0),counters.get('pswpout',0))
    old=_last_swap_sample;_last_swap_sample=current
    if not old or now-old[0]<1:return 0.0,0.0
    page=os.sysconf('SC_PAGE_SIZE');seconds=now-old[0]
    return tuple(max(0,current[i]-old[i])*page/1048576/seconds for i in (1,2))


def temperatures(thermal_root='/sys/class/thermal',hwmon_root='/sys/class/hwmon'):
    """Use kernel thermal and hwmon sensors, including CPU package/core readings."""
    values=[]
    for pattern in ('thermal_zone*/temp',):
        for path in Path(thermal_root).glob(pattern):
            try:
                value=int(path.read_text().strip())/1000
                if 0<value<150:values.append(value)
            except (OSError,ValueError):
                pass
    for path in Path(hwmon_root).glob('hwmon*/temp*_input'):
        try:
            value=int(path.read_text().strip())/1000
            if 0<value<150:values.append(value)
        except (OSError,ValueError):
            pass
    return values


def evaluate_pressure(stats,previous=''):
    """Resource guard with active-memory signals and per-reason hysteresis."""
    prior=set(filter(None,previous.split(', ')))
    mem=stats['ram'];used=stats['swap'];total=stats['total'];disk=stats['disk'];temp=stats.get('temp')
    some=stats.get('psiMemSome',0.0);full=stats.get('psiMemFull',0.0)
    swap_rate=max(stats.get('swapInMiBs',0.0),stats.get('swapOutMiBs',0.0))
    reasons=[]
    if mem < (2000 if 'RAM' in prior else 1500):reasons.append('RAM')
    psi_limit=(some>=2.0 or full>=0.2) if 'PSI memoria' in prior else (some>=5.0 or full>=1.0)
    if psi_limit:reasons.append('PSI memoria')
    ratio=used/total if total else 0.0
    if 'swap' in prior:
        # A high historical swap occupancy is not active pressure by itself.
        # Use a lower recovery watermark than the 2 GiB entry threshold, and
        # retain PSI and swap-rate signals so real contention still suspends work.
        swap_pressure=swap_rate>=16.0 or (ratio>=0.85 and (mem<1500 or some>=2.0 or full>=0.2 or swap_rate>=2.0))
    else:
        swap_pressure=(ratio>=0.90 and (mem<2000 or some>=5.0 or full>=1.0 or swap_rate>=8.0)) or swap_rate>=16.0
    if swap_pressure:reasons.append('swap')
    if disk < (8192 if 'disco' in prior else 6144):reasons.append('disco')
    hot=temp is not None and (temp>78 if 'temperatura' in prior else temp>84.9)
    if hot:reasons.append('temperatura')
    return ', '.join(reasons)


def command(*args):
    return subprocess.check_output(args,timeout=30,stderr=subprocess.DEVNULL,text=True).strip()


def resources(previous=''):
    values={s.split(':')[0]:int(s.split()[1])//1024 for s in Path('/proc/meminfo').read_text().splitlines()
            if s.split(':')[0] in ('MemAvailable','SwapTotal','SwapFree')}
    temps=temperatures()
    free=shutil.disk_usage(BASE).free//2**20
    temp=max(temps,default=None)
    mem=values['MemAvailable']
    total=values['SwapTotal']
    used=total-values['SwapFree']
    swap_in,swap_out=swap_activity()
    stats=dict(ram=mem,swap=used,total=total,disk=free,temp=temp,
        psiMemSome=psi_avg10('/proc/pressure/memory','some'),
        psiMemFull=psi_avg10('/proc/pressure/memory','full'),
        psiIoSome=psi_avg10('/proc/pressure/io','some'),
        psiIoFull=psi_avg10('/proc/pressure/io','full'),
        swapInMiBs=round(swap_in,3),swapOutMiBs=round(swap_out,3))
    return stats,evaluate_pressure(stats,previous)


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
