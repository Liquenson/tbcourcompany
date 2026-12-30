"""Private, local-only credit assignment and optional watermarked exports."""
import argparse, fcntl, hashlib, json, os, re, resource, shutil, subprocess, tempfile
from pathlib import Path
import worker as w


def identity(path):
    data=json.loads(Path(path).read_text())
    if set(data)!={'brand','artist','instagram'}:
        raise ValueError('identity fields')
    for value in data.values():
        if not isinstance(value,str) or not value.isprintable() or not 1<=len(value.strip())<=64:
            raise ValueError('identity value')
    if not re.fullmatch(r'@[A-Za-z0-9_][A-Za-z0-9_.]{0,29}',data['instagram']):
        raise ValueError('Instagram handle')
    return data


def assign(db, scopes, data):
    with db:
        for scope in scopes:
            if scope!='default' and not db.execute(
                    'SELECT 1 FROM files WHERE present AND NOT duplicate AND sha=?',(scope,)).fetchone():
                raise ValueError('unavailable asset')
            if data is None:
                if scope=='default':
                    raise ValueError('default required')
                db.execute('DELETE FROM credits WHERE scope=?',(scope,))
            else:
                db.execute('''INSERT INTO credits VALUES(:scope,:brand,:artist,:instagram)
                    ON CONFLICT(scope) DO UPDATE SET brand=excluded.brand,artist=excluded.artist,
                    instagram=excluded.instagram WHERE (brand,artist,instagram) IS NOT
                    (excluded.brand,excluded.artist,excluded.instagram)''',dict(data,scope=scope))
            db.execute("INSERT INTO audit(event,sha) VALUES('art-credit',?)",(scope,))


def overlay(width,height,label):
    from PIL import Image, ImageDraw, ImageFont
    layer=Image.new('RGBA',(width,height))
    draw=ImageDraw.Draw(layer)
    portrait=height>width
    margin=round(min(width,height)*0.035)
    size=round(min(width,height)*(0.031 if portrait else 0.036))
    while size>=8:
        font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',size)
        if draw.textlength(label,font=font)<width*(0.78 if portrait else 0.52):
            break
        size-=1
    else:
        raise ValueError('credit too long for this resolution')
    x=width-margin
    y=height-max(margin,round(height*(0.065 if portrait else 0.05)))
    draw.text((x+1,y+1),label,font=font,anchor='rb',fill=(0,0,0,165),stroke_width=1)
    draw.text((x,y),label,font=font,anchor='rb',fill=(255,255,255,192))
    return layer


def export(db,sha):
    from PIL import Image
    row=db.execute("""SELECT name,brand,instagram,artist FROM attribution
        JOIN files USING(sha) JOIN jobs USING(sha)
        WHERE sha=? AND present AND NOT duplicate AND profile=720 AND status='done'""",(sha,)).fetchone()
    if not row or not re.fullmatch('[a-f0-9]{64}',sha):
        raise ValueError('unavailable asset')
    name,brand,handle,artist=row
    video=Path(name).suffix.lower() in w.VIDEO
    suffix='.mp4' if video else '.webp'
    source=w.BASE/(sha+('.720.mp4' if video else '.photo.webp'))
    if source.is_symlink() or not source.is_file() or source.stat().st_nlink!=1:
        raise ValueError('unsafe derivative')
    if shutil.disk_usage(w.BASE).free<6*1024*w.MiB or sum(p.stat().st_size for p in w.BASE.iterdir())>18*1024*w.MiB:
        raise OSError('storage limit')
    label=f'© {brand} · {handle}'
    with tempfile.TemporaryDirectory(dir=w.BASE) as folder:
        output=Path(folder)/('marked'+suffix)
        if video:
            dims=subprocess.check_output(['ffprobe','-v','error','-select_streams','v:0',
                '-show_entries','stream=width,height','-of','csv=p=0',source],timeout=30)
            width,height=map(int,dims.split(b','))
            layer=Path(folder)/'credit.png'
            overlay(width,height,label).save(layer)
            subprocess.run(['ffmpeg','-nostdin','-v','error','-threads','2','-i',source,'-i',layer,
                '-filter_complex_threads','1','-filter_complex','[0:v][1:v]overlay=0:0:format=auto,format=yuv420p[v]',
                '-map','[v]','-map','0:a:0?','-map_metadata','-1','-c:a','copy','-c:v','libx264',
                '-threads','2','-preset','veryfast','-crf','20','-movflags','+faststart',output],
                check=True,timeout=1800)
        else:
            with Image.open(source,formats=['WEBP']) as photo:
                image=photo.convert('RGBA')
                image.alpha_composite(overlay(*image.size,label))
                image.save(output,quality=90,exif=b'',xmp=b'')
        with output.open('rb') as f:
            token=hashlib.file_digest(f,'sha256').hexdigest()
        target=w.BASE/(sha+'.'+token+'.marked'+suffix)
        if target.exists() or target.is_symlink():
            if target.is_symlink() or not target.is_file() or target.stat().st_nlink!=1:
                raise ValueError('unsafe destination')
            with target.open('rb') as f:
                if w.digest(f)!=token:
                    raise ValueError('damaged export')
        else:
            os.link(output,target)
        with db:
            db.execute('INSERT OR REPLACE INTO watermarks VALUES(?,?)',(sha,token))
            db.execute("INSERT INTO audit(event,sha,detail) VALUES('watermark',?,?)",(sha,token))


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('action',choices=['default','assign','reset','mark'])
    parser.add_argument('targets',nargs='*')
    parser.add_argument('--identity',type=Path,default=Path(__file__).with_name('identity.json'))
    args=parser.parse_args()
    os.umask(0o077)
    if w.BASE.resolve()!=w.BASE or w.BASE.stat().st_mode & 0o077:
        raise ValueError('private directory')
    for item in w.BASE.iterdir():
        if item.is_symlink() or (item.is_file() and item.stat().st_nlink!=1):
            raise ValueError('unsafe state')
    lock=(w.BASE/'lock').open('a')
    fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    resource.setrlimit(resource.RLIMIT_FSIZE,(2048*w.MiB,)*2)
    resource.setrlimit(resource.RLIMIT_AS,(3072*w.MiB,)*2)
    db=w.connect()
    targets=list(dict.fromkeys(args.targets))
    if args.action=='default':
        if targets:
            parser.error('no targets for default')
        targets=['default']
    elif targets==['all']:
        targets=[r[0] for r in db.execute('SELECT DISTINCT sha FROM files WHERE present AND NOT duplicate')]
    elif not targets or not all(re.fullmatch('[a-f0-9]{64}',s) for s in targets):
        parser.error('specify SHA-256 values or all')
    try:
        if args.action=='mark':
            for sha in targets:
                export(db,sha)
        else:
            assign(db,targets,None if args.action=='reset' else identity(args.identity))
    finally:
        with w.sqlite3.connect(w.BASE/'backup.db') as backup:
            db.backup(backup)
    print(args.action,len(targets))


if __name__=='__main__':
    main()
