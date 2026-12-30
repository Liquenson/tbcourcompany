"""Verify opt-in and credit binding on a disposable snapshot of a real marked photo."""
from contextlib import closing
import json, os, shutil, sqlite3, tempfile
from pathlib import Path
import media

os.umask(0o077)
with tempfile.TemporaryDirectory(dir=media.STATE) as scratch, closing(sqlite3.connect(':memory:')) as db:
    db.row_factory=sqlite3.Row
    original=media.w.BASE
    with closing(sqlite3.connect(f"file:{original}/catalog.db?mode=ro",uri=True)) as live:
        live.backup(db)
    selected=next(row for row in db.execute('SELECT * FROM attribution WHERE token IS NOT NULL')
                  if (original/(row['sha']+'.photo.webp')).is_file())
    token=selected['token']
    photo=selected['sha']+'.photo.webp'
    media.STATE=media.w.BASE=Path(scratch)
    shutil.copyfile(original/photo,media.w.BASE/photo)
    # Restrict the isolated snapshot to a previously marked derivative.
    with db:
        db.execute('UPDATE files SET present=(sha=?)',(selected['sha'],))
        db.execute('DELETE FROM watermarks WHERE sha=?',(selected['sha'],))
    assert '0 generadas' in media.marks(db)
    order={k:selected[k] for k in ('sha','artist','brand','instagram')}
    order['privateExport']=True
    orders=media.STATE/'watermark-orders.json'
    orders.write_text(json.dumps([{**order,'artist':order['artist']+' '}]))
    assert '0 generadas' in media.marks(db)
    orders.write_text(json.dumps([order]))
    assert '1 generadas' in media.marks(db)
    assert db.execute('SELECT token FROM watermarks WHERE sha=?',(selected['sha'],)).fetchone()[0]==token
    assert '0 generadas' in media.marks(db)
print('OK · copia real, encargo privado, coincidencia de crédito, SHA e idempotencia')
