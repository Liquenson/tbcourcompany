"""Private editorial decisions for Creative Studio; never grants rights or publishes."""
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys
import time

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'plug'))
import worker as w

STUDIO=Path.home()/'Documentos/TBC_CREATIVE_STUDIO'
MANIFEST=STUDIO/'Reports/raw-edit-manifest.json'
HEX=re.compile(r'^[a-f0-9]{64}$')
MAX_BODY=32768


def require(value,message='review refused'):
    if not value:
        raise ValueError(message)


def private_file(path):
    st=path.lstat()
    require(stat.S_ISREG(st.st_mode) and not stat.S_ISLNK(st.st_mode)
            and st.st_uid==os.getuid() and st.st_nlink==1 and not st.st_mode&0o077)
    require(path.resolve(strict=True)==path)


def digest(path):
    h=hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda:stream.read(1024*1024),b''):h.update(chunk)
    return h.hexdigest()


def selected_derivative(item,variant):
    video=bool(item.get('videoCodec'))
    choices=({'natural':('editPath','editSha256'),'signature':('signaturePath','signatureSha256')}
             if video else {'natural':('editPath','editSha256'),'darktable':('darktablePath','darktableSha256'),
                            'signature':('signaturePath','signatureSha256')})
    require(variant in choices,'variant unavailable')
    path_key,hash_key=choices[variant]
    path=Path(item.get(path_key,''))
    require(path.is_absolute() and path.resolve(strict=True).is_relative_to(STUDIO.resolve(strict=True)),
            'derivative outside Studio')
    private_file(path)
    expected=item.get(hash_key)
    require(isinstance(expected,str) and HEX.fullmatch(expected) and digest(path)==expected,
            'derivative hash mismatch')
    return path


def load_manifest():
    private_file(MANIFEST)
    data=json.loads(MANIFEST.read_text())
    require(isinstance(data.get('items'),dict))
    return data['items']


def review(request):
    require(isinstance(request,dict) and set(request)=={'decision','items'})
    decision=request['decision']
    require(decision in ('approved','pending'))
    items=request['items']
    require(isinstance(items,list) and 1<=len(items)<=30)
    seen=set();notes={}
    manifest=load_manifest()
    for row in items:
        require(isinstance(row,dict) and set(row)=={'sha','variant','note'})
        sha=row['sha'];variant=row['variant'];note=row['note']
        require(isinstance(sha,str) and HEX.fullmatch(sha) and sha not in seen)
        require(isinstance(note,str) and len(note)<=500 and not any(ord(ch)<32 for ch in note))
        seen.add(sha);notes[sha]=(variant,note)
        item=manifest.get(sha)
        require(item and item.get('sourceSha256')==sha)
        selected_derivative(item,variant)
    value='approved' if decision=='approved' else 'pending'
    with w.acquire():
        db=w.connect()
        try:
            db.row_factory=__import__('sqlite3').Row
            db.execute('BEGIN IMMEDIATE')
            db.execute("""CREATE TABLE IF NOT EXISTS creative_review_history(
              id INTEGER PRIMARY KEY, at INTEGER NOT NULL DEFAULT(unixepoch()),
              sha TEXT NOT NULL, decision TEXT NOT NULL CHECK(decision IN ('approved','pending')),
              variant TEXT NOT NULL, reviewer TEXT NOT NULL, note TEXT NOT NULL DEFAULT '')""")
            db.execute('CREATE INDEX IF NOT EXISTS creative_review_sha ON creative_review_history(sha,id DESC)')
            resolved=[]
            for sha,(variant,note) in notes.items():
                rows=db.execute("SELECT sha,rights,editorial,visibility,duplicate FROM files WHERE sha=? AND present=1",(sha,)).fetchall()
                require(len(rows)==1 and not rows[0]['duplicate'] and rows[0]['visibility']=='private')
                # This control only sets the editorial decision. It cannot grant rights or visibility.
                before_rights=rows[0]['rights']
                changed=db.execute('UPDATE files SET editorial=? WHERE sha=? AND present=1 AND duplicate=0',(value,sha)).rowcount
                require(changed==1)
                detail=json.dumps({'decision':value,'variant':variant,'reviewer':'operator','note':note},
                                  ensure_ascii=False,separators=(',',':'))
                db.execute("INSERT INTO creative_review_history(sha,decision,variant,reviewer,note) VALUES(?,? ,?,'operator',?)",
                           (sha,value,variant,note))
                db.execute("INSERT INTO audit(event,sha,detail) VALUES('editorial-review',?,?)",(sha,detail))
                after=db.execute('SELECT rights,visibility FROM files WHERE sha=? AND present=1',(sha,)).fetchone()
                require(after['rights']==before_rights and after['visibility']=='private')
                resolved.append(sha[:12])
            db.commit()
            return {'ok':True,'decision':value,'count':len(resolved),'sha':resolved,
                    'rightsChanged':False,'visibility':'private','published':False}
        except BaseException:
            db.rollback()
            raise
        finally:
            db.close()


def main():
    raw=sys.stdin.buffer.read(MAX_BODY+1)
    require(len(raw)<=MAX_BODY,'body too large')
    request=json.loads(raw)
    print(json.dumps(review(request),ensure_ascii=False))


if __name__=='__main__':
    try:main()
    except Exception:
        print(json.dumps({'ok':False,'message':'No se pudo registrar la revisión; actualiza el panel y vuelve a comprobar.'}))
        raise SystemExit(1)
