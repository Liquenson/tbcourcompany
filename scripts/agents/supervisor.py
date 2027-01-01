"""One resident scheduler. Only fixed workers can be dispatched."""
from functools import cache
import fcntl, json, os, signal, socket, stat, subprocess, sys, tempfile, time
from pathlib import Path
from registry import BASE, SPECS, audit, claim, connect, enqueue, initialize, recover, retry
from operations import resources, permissions

stopping=False
MAX_SUSPENDED_SECONDS=180
STABLE_RESUME_SECONDS=45


def suspension_expired(since,now,limit=MAX_SUSPENDED_SECONDS):
    return since is not None and now-since>=limit


def stable_resume_expired(clear_since,now,limit=STABLE_RESUME_SECONDS):
    return clear_since is not None and now-clear_since>=limit


def halt(*_):
    global stopping
    stopping=True


def notify(message):
    target=os.getenv('NOTIFY_SOCKET')
    if target:
        with socket.socket(socket.AF_UNIX,socket.SOCK_DGRAM) as sock:
            sock.sendto(message.encode(),target.replace('@','\0',1) if target.startswith('@') else target)


@cache
def head_file():
    return Path(subprocess.check_output(['git','rev-parse','--git-path','HEAD'],text=True,timeout=3).strip())


def heartbeat(db):
    last=db.execute('SELECT pressure FROM health WHERE id=1').fetchone()
    stats,pressure=resources(last[0] if last else '')
    try:
        permissions()
    except OSError:
        pressure='permisos privados'
    if head_file().read_text().strip()!='ref: refs/heads/tbc-plug-and-publish':
        raise PermissionError('branch')
    with db:
        last=db.execute('SELECT pressure FROM health WHERE id=1').fetchone()
        if last and last[0]!=pressure:
            audit(db,'recursos',32,pressure or 'normal')
        db.execute('INSERT OR REPLACE INTO health VALUES(1,unixepoch(),?,?)',(json.dumps(stats),pressure))
    notify('WATCHDOG=1')
    return pressure


def command(i):
    if not 1<=i<=len(SPECS):
        raise ValueError()
    if i<=11 or i==13:
        return [sys.executable,'-B','scripts/agents/media.py',str(i)]
    if i>=29:
        return [sys.executable,'-B','scripts/agents/operations.py',str(i)]
    return ['node','scripts/agents/editorial.mjs',str(i)]


def complete(db,task,data,metrics,problem=None):
    i=task['agent']
    with db:
        db.execute('BEGIN IMMEDIATE')
        db.execute('UPDATE tasks SET ms=?,cpu=?,rss=? WHERE id=?',(*metrics,task['id']))
        status=db.execute('SELECT state FROM tasks WHERE id=?',(task['id'],)).fetchone()[0]
        if status!='running':
            return
        if problem:
            if problem=='Pausa de seguridad prolongada':
                db.execute("""UPDATE tasks SET state='queued',attempts=max(0,attempts-1),
                    ready=unixepoch()+60,summary=?,ended=unixepoch() WHERE id=?""",
                    (problem,task['id']))
                audit(db,'reprogramación por recursos',i,problem)
                return
            retry(db,task,problem)
            return
        db.execute("""UPDATE tasks SET state='done',summary=?,blocked=?,ended=unixepoch() WHERE id=?""",
                   (data['summary'][:500],str(data.get('blocked') or '')[:400],task['id']))
        if i in (8,9) and data.get('more') is True:
            enqueue(db,i,'continuación multimedia persistente')
        if i==1 and data.get('changed'):
            for child in range(2,17):
                enqueue(db,child,'cambio multimedia')
            audit(db,'cambio',1,'conciliación solicitada')


def dispatch(db,pressure):
    """Serialize every local media operation before claiming persistent work."""
    fd=os.open(BASE/'dispatch.lock',os.O_CREAT|os.O_NOFOLLOW|os.O_RDWR|os.O_NONBLOCK,0o600)
    try:
        info=os.fstat(fd)
        if (not stat.S_ISREG(info.st_mode) or info.st_nlink!=1
                or info.st_uid!=os.getuid() or info.st_mode & 0o077):
            raise PermissionError('dispatch lock')
        try:
            fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:
            return False
        project=BASE.parents[1]
        project_fd=os.open(project,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
        try:
            try:
                fcntl.flock(project_fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
            except BlockingIOError:
                return False
            task=claim(db,pressure)
            if task:
                execute(db,task,fd)
            return bool(task)
        finally:
            os.close(project_fd)
    finally:
        os.close(fd)


def execute(db,task,dispatch_fd):
    i=task['agent']
    started=time.monotonic()
    timeout=7200 if i<=11 or i==13 else 1800 if i==31 else 240
    problem=None
    data={}
    with tempfile.TemporaryFile(dir=BASE) as output:
        env={k:os.environ[k] for k in ('PATH','HOME','LANG','XDG_RUNTIME_DIR','DBUS_SESSION_BUS_ADDRESS') if k in os.environ}
        proc=subprocess.Popen(command(i),stdin=subprocess.DEVNULL,stdout=output,stderr=subprocess.DEVNULL,
                              start_new_session=True,env=env,pass_fds=(dispatch_fd,))
        last=started
        suspended=False
        suspended_since=None
        clear_since=None
        termination_sent=False
        while True:
            pid,status,usage=os.wait4(proc.pid,os.WNOHANG)
            if pid:
                proc.returncode=os.waitstatus_to_exitcode(status)
                break
            now=time.monotonic()
            if now-last>=4:
                pressure=heartbeat(db)
                if i in (1,3,6,7,8,9,11,13,31) and suspended!=bool(pressure):
                    suspended=bool(pressure)
                    if suspended:
                        if suspended_since is None:suspended_since=now
                        clear_since=None
                    else:
                        clear_since=now
                    try:
                        os.killpg(proc.pid,signal.SIGSTOP if suspended else signal.SIGCONT)
                    except ProcessLookupError:
                        pass
                    with db:
                        audit(db,'suspensión' if suspended else 'continuación',i,pressure)
                if not suspended and stable_resume_expired(clear_since,now):
                    suspended_since=None
                    clear_since=None
                last=now
            cancelled=db.execute('SELECT state FROM tasks WHERE id=?',(task['id'],)).fetchone()[0]!='running'
            pressure_timeout=suspended and suspension_expired(suspended_since,now)
            if (stopping or cancelled or now-started>timeout or pressure_timeout) and not termination_sent:
                if pressure_timeout:problem='Pausa de seguridad prolongada'
                else:problem='Interrumpida' if stopping or cancelled else 'Límite de tiempo'
                termination_sent=True
                try:
                    os.killpg(proc.pid,signal.SIGTERM)
                    time.sleep(.4)
                    os.killpg(proc.pid,signal.SIGKILL)
                except ProcessLookupError:
                    pass
            time.sleep(.2)
        elapsed=int((time.monotonic()-started)*1000)
        metrics=(elapsed,round(usage.ru_utime+usage.ru_stime,3),usage.ru_maxrss)
        if not problem:
            try:
                output.seek(0)
                data=json.loads(output.read(65536))
                if not isinstance(data.get('summary'),str):
                    raise ValueError()
            except (ValueError,TypeError,AttributeError):
                problem='Respuesta inválida'
            if proc.returncode:
                problem=f'Error de ejecución ({proc.returncode})'
                if i<=11 or i==13:
                    problem=str(data.get('summary',problem))[:150] if isinstance(data,dict) else problem
        complete(db,task,data,metrics,problem)


def tick(db):
    with db:
        db.execute('BEGIN IMMEDIATE')
        last=db.execute('SELECT max(created) FROM tasks WHERE agent=1').fetchone()[0]
        if not last or last<=time.time()-890:
            enqueue(db,1,'temporizador')
            db.execute("UPDATE agents SET due=unixepoch()+900 WHERE id=1 AND mode!='detenido'")


def main():
    os.umask(0o077)
    db=connect()
    if sys.argv[1:]==['tick']:
        tick(db)
        return
    if sys.argv[1:]==['init']:
        initialize(db)
        return
    if sys.argv[1:]:
        raise SystemExit(2)
    lock=os.open(BASE/'supervisor.lock',os.O_CREAT|os.O_NOFOLLOW|os.O_RDWR,0o600)
    try:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    except BlockingIOError:
        raise SystemExit(73)
    initialize(db)
    recover(db)
    with db:
        enqueue(db,29,'arranque')
    signal.signal(signal.SIGTERM,halt)
    signal.signal(signal.SIGINT,halt)
    with db:
        audit(db,'inicio',32,'cola recuperada')
    heartbeat(db)
    notify('READY=1')
    last=0
    while not stopping:
        if time.monotonic()-last>=4 or not last:
            pressure=heartbeat(db)
            last=time.monotonic()
        if dispatch(db,pressure):
            last=0
        else:
            time.sleep(2)
    notify('STOPPING=1')
    with db:
        audit(db,'parada',32,'segura')
        db.execute('UPDATE health SET beat=0')
    db.close()


if __name__=='__main__':
    main()
