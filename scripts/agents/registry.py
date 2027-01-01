"""One definition per runnable local capability. Dependencies form a DAG."""
from pathlib import Path
import json, os, sqlite3, time

BASE = Path.cwd()/'.tbc-media/agents'
PLUG = BASE.parent/'plug'
DAY = 86400
# Name, department, prerequisites, local permission, interval in seconds.
SPECS = [
 ('Media Scanner','Medios',[], 'Escanear la fuente vigente sin recuperar SHA retirados',900),
 ('Media Inventory','Medios',[1], 'Contabilizar archivos, categorías, cambios y bytes',0),
 ('Metadata','Medios',[2], 'Extraer y comprobar metadatos técnicos',0),
 ('Classification','Medios',[3], 'Clasificar orientación y taxonomía editable desde el CMS privado',0),
 ('Duplicate Detection','Medios',[2], 'Comprobar retenciones por SHA-256',0),
 ('Thumbnail','Medios',[4,5], 'Preparar o verificar carteles WebP',0),
 ('Photo Optimization','Medios',[6], 'Gestionar derivados fotográficos WebP',0),
 ('Video Optimization','Medios',[6], 'Gestionar vídeo H.264 y audio',0),
 ('RAW Processing','Medios',[6], 'Procesar previsualizaciones RAW',0),
 ('DAM Manager','Medios',[7,8,9], 'Conciliar categorías privadas, permisos, catálogo y derivados',0),
 ('Visual AI','Medios',[10], 'Medir imágenes localmente, sin inferencia semántica',0),
 ('Copyright','Derechos',[5], 'Evaluar evidencias sin aprobar derechos',0),
 ('Watermark','Derechos',[10,12], 'Crear y verificar marcas privadas por encargo',0),
 ('Editorial','Derechos',[10,12], 'Preparar revisión y créditos',0),
 ('Licensing','Derechos',[12], 'Revisar restricciones de licencia',0),
 ('Social Media Planner','Canales',[12,14,15], 'Planificar sin enviar',0),
 ('Website Publishing','Canales',[12,13,14,15], 'Mantener catálogo vacío hasta que cada obra vigente tenga derechos, marca y revisión',0),
 *[(name,'Canales',[12,16], 'Preparar y validar borrador privado de '+name,0)
   for name in ('Instagram','Facebook','YouTube','TikTok','X','Pinterest','Threads')],
 ('Marketing','Negocio',[14], 'Preparar campaña local, Ollama opcional',DAY),
 ('SEO','Negocio',[], 'Analizar metadatos y rutas web',DAY),
 ('Analytics','Negocio',[], 'Agregar datos locales disponibles',DAY),
 ('Monetization','Negocio',[15], 'Evaluar preparación sin cobrar',DAY),
 ('Security','Sistema',[], 'Auditar permisos y exposición local',300),
 ('Backup','Sistema',[], 'Respaldar y cotejar SQLite',DAY),
 ('Automation','Sistema',[], 'Inspeccionar servicios e integridad diaria',DAY),
 ('Supervisor','Sistema',[], 'Auditoría semanal del supervisor permanente',7*DAY)
]


def connect():
    if BASE.resolve()!=BASE or BASE.stat().st_mode & 0o077:
        raise PermissionError('private state required')
    path=BASE/'queue.db'
    if path.is_symlink() or (path.exists() and (path.stat().st_nlink!=1 or path.stat().st_mode & 0o077)):
        raise PermissionError('unsafe database')
    db=sqlite3.connect(path,timeout=4)
    db.row_factory=sqlite3.Row
    return db


def initialize(db):
    if db.execute('PRAGMA user_version').fetchone()[0] not in (0,1):
        raise ValueError('unsupported schema')
    db.executescript("""
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS agents(
      id INTEGER PRIMARY KEY, name TEXT, dept TEXT, deps TEXT, capability TEXT,
      interval INTEGER, priority INTEGER, due INTEGER, mode TEXT DEFAULT 'activo',
      revision INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS tasks(
      id INTEGER PRIMARY KEY, agent INTEGER NOT NULL, reason TEXT, state TEXT DEFAULT 'queued',
      created INTEGER DEFAULT(unixepoch()), ready INTEGER DEFAULT(unixepoch()),
      attempts INTEGER DEFAULT 0, started INTEGER, ended INTEGER, summary TEXT, blocked TEXT,
      ms INTEGER, cpu REAL, rss INTEGER);
    CREATE UNIQUE INDEX IF NOT EXISTS outstanding ON tasks(agent) WHERE state IN ('queued','running');
    CREATE INDEX IF NOT EXISTS history ON tasks(agent,id DESC);
    CREATE TABLE IF NOT EXISTS events(at INTEGER DEFAULT(unixepoch()),actor TEXT,action TEXT,target TEXT,result TEXT);
    CREATE TABLE IF NOT EXISTS health(id INTEGER PRIMARY KEY,beat INTEGER,resources TEXT,pressure TEXT);
    PRAGMA user_version=1;
    """)
    with db:
        for i,(name,dept,deps,cap,interval) in enumerate(SPECS,1):
            db.execute("""INSERT INTO agents(id,name,dept,deps,capability,interval,priority,due)
              VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,dept=excluded.dept,
              deps=excluded.deps,capability=excluded.capability,interval=excluded.interval,priority=excluded.priority""",
              (i,name,dept,json.dumps(deps),cap,interval,0 if i==29 else 1 if i in (1,5,12) else i,
               int(time.time())+interval if interval else None))


def enqueue(db,i,reason):
    db.execute("""INSERT OR IGNORE INTO tasks(agent,reason)
       SELECT id,? FROM agents WHERE id=? AND mode!='detenido'""",(reason,i))


def audit(db,action,target,result):
    db.execute("INSERT INTO events(actor,action,target,result) VALUES('supervisor',?,?,?)",
               (action,str(target),result))


def retry(db,row,why):
    again=row['attempts']<3
    db.execute("""UPDATE tasks SET state=?,ready=unixepoch()+?,summary=?,ended=unixepoch() WHERE id=?""",
        ('queued' if again else 'failed',10*max(1,row['attempts']),why,row['id']))
    audit(db,'reintento' if again else 'agotado',row['agent'],why)


def recover(db):
    with db:
        for row in db.execute("SELECT * FROM tasks WHERE state='running'").fetchall():
            retry(db,row,'Interrupción detectada')


def claim(db,pressure):
    with db:
        db.execute('BEGIN IMMEDIATE')
        for row in db.execute("SELECT * FROM agents WHERE due<=unixepoch() AND mode!='detenido'").fetchall():
            enqueue(db,row['id'],'programación')
            db.execute('UPDATE agents SET due=unixepoch()+interval WHERE id=?',(row['id'],))
        for task in db.execute("""SELECT t.*,a.deps FROM tasks t JOIN agents a ON t.agent=a.id
          WHERE t.state='queued' AND a.mode='activo' AND t.ready<=unixepoch()
          ORDER BY a.priority,t.id""").fetchall():
            if pressure and task['agent']!=29:
                continue
            wait=False
            for dep in json.loads(task['deps']):
                previous=db.execute('SELECT state FROM tasks WHERE agent=? ORDER BY id DESC LIMIT 1',(dep,)).fetchone()
                if not previous:
                    enqueue(db,dep,'dependencia')
                if not previous or previous['state']!='done':
                    wait=True
            if wait:
                continue
            db.execute("""UPDATE tasks SET state='running',started=unixepoch(),ended=NULL,
                attempts=attempts+1 WHERE id=?""",(task['id'],))
            return db.execute('SELECT * FROM tasks WHERE id=?',(task['id'],)).fetchone()
