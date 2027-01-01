"""Private, resumable RAW development for TBC Creative Studio.

RAW masters are decoded by RawTherapee from the Bayer source. The Darktable
export is a separate comparison candidate, never the source of the final
master or web derivative. This module does not approve rights or publication.
"""
import hashlib
import json
import math
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tempfile
import time
import traceback

from PIL import Image, ImageFilter, ImageStat

# Keep direct unit-test and CLI imports equivalent to the supervisor path.
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'plug'))
import worker as w
import watermark as watermark_profile

STUDIO = Path.home() / 'Documentos/TBC_CREATIVE_STUDIO'
MiB = 1024**2
BASE_PROFILE = Path('/usr/share/rawtherapee/profiles/Auto-Matched Curve - ISO Medium.pp3')
LOW_PROFILE = Path('/usr/share/rawtherapee/profiles/Auto-Matched Curve - ISO Low.pp3')
HIGH_PROFILE = Path('/usr/share/rawtherapee/profiles/Auto-Matched Curve - ISO High.pp3')
NATURAL_PROFILE = STUDIO / 'Projects/RawTherapee/Natural Professional.pp3'
MANIFEST = STUDIO / 'Reports/raw-edit-manifest.json'
WATERMARK_MANIFEST = STUDIO / 'Reports/watermarked-manifest-v2.json'
IDENTITY = Path(__file__).resolve().parents[1] / 'plug/identity.json'


def require(value, message='creative media validation'):
    if not value:
        raise ValueError(message)


def private_file(path):
    st = path.lstat()
    require(stat.S_ISREG(st.st_mode) and not stat.S_ISLNK(st.st_mode)
            and st.st_uid == os.getuid() and st.st_nlink == 1 and not st.st_mode & 0o077)


def setup():
    st = STUDIO.lstat()
    require(stat.S_ISDIR(st.st_mode) and not stat.S_ISLNK(st.st_mode)
            and st.st_uid == os.getuid() and not st.st_mode & 0o077)
    for relative in ('Working','Masters/Photos','Edited/Photos','Projects/RawTherapee',
                     'Projects/Darktable','Previews/Compare','Previews/Photos',
                     'Exports/Web','Reports'):
        path = STUDIO / relative
        st = path.lstat()
        require(stat.S_ISDIR(st.st_mode) and not stat.S_ISLNK(st.st_mode)
                and st.st_uid == os.getuid() and not st.st_mode & 0o077)
    require(all(path.is_file() and not path.is_symlink()
                for path in (BASE_PROFILE,LOW_PROFILE,HIGH_PROFILE)))
    if not NATURAL_PROFILE.exists():
        shutil.copyfile(BASE_PROFILE,NATURAL_PROFILE);os.chmod(NATURAL_PROFILE,0o600)
    else:
        private_file(NATURAL_PROFILE)
        if hash_file(NATURAL_PROFILE)!=hash_file(BASE_PROFILE):
            replacement=NATURAL_PROFILE.with_name(NATURAL_PROFILE.name+'.tmp')
            require(not replacement.exists() and not replacement.is_symlink())
            shutil.copyfile(BASE_PROFILE,replacement);os.chmod(replacement,0o600)
            replace_private(replacement,NATURAL_PROFILE,'natural-professional','profile-base')
    for tool in ('rawtherapee-cli','darktable-cli','exiftool','convert'):
        require(shutil.which(tool) is not None, 'missing local editor')


def hash_file(path):
    digest = hashlib.sha256()
    with path.open('rb') as src:
        for chunk in iter(lambda: src.read(1024*1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def copy_private_derivative(source,target,expected_sha):
    """Install a missing private DAM candidate without replacing any existing file."""
    private_file(source)
    require(hash_file(source)==expected_sha,'private derivative source hash mismatch')
    try:
        fd=os.open(target,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600)
    except FileExistsError:
        private_file(target)
        return hash_file(target)==expected_sha
    identity=None
    try:
        with source.open('rb') as incoming,os.fdopen(fd,'wb') as outgoing:
            identity=os.fstat(outgoing.fileno())
            shutil.copyfileobj(incoming,outgoing,1024*1024)
            outgoing.flush();os.fsync(outgoing.fileno())
        private_file(target)
        require(hash_file(target)==expected_sha,'private derivative copy mismatch')
        return True
    except BaseException:
        if identity:
            try:
                current=target.lstat()
                if (stat.S_ISREG(current.st_mode) and current.st_dev==identity.st_dev
                        and current.st_ino==identity.st_ino and current.st_uid==os.getuid()):
                    target.unlink()
            except OSError:
                pass
        raise


def atomic_json(path, value):
    temporary = path.with_name(path.name + '.' + str(os.getpid()) + '.tmp')
    require(not temporary.exists() and not temporary.is_symlink())
    with temporary.open('x', encoding='utf-8') as out:
        json.dump(value,out,ensure_ascii=False,indent=2)
        out.write('\n');out.flush();os.fsync(out.fileno())
    os.chmod(temporary,0o600)
    os.replace(temporary,path)


def replace_private(source,target,sha,variant):
    if target.exists() or target.is_symlink():
        require(not target.is_symlink(),'refusing private symlink replacement')
        private_file(target)
        old=hash_file(target)
        backup=STUDIO/'Backups'/f'pre-studio-{sha}-{variant}-{old}.{target.suffix.lstrip(".") or "bin"}'
        if not backup.exists():
            shutil.copyfile(target,backup);os.chmod(backup,0o600)
            require(hash_file(backup)==old,'private derivative backup mismatch')
        else:
            private_file(backup);require(hash_file(backup)==old,'existing private backup mismatch')
    os.replace(source,target);os.chmod(target,0o600)


def diagnostic(kind,sha,error):
    path=STUDIO/'Reports/edit-engine-errors.log'
    fd=os.open(path,os.O_WRONLY|os.O_APPEND|os.O_CREAT|os.O_NOFOLLOW,0o600)
    try:
        st=os.fstat(fd)
        require(stat.S_ISREG(st.st_mode) and st.st_uid==os.getuid() and st.st_nlink==1)
        os.fchmod(fd,0o600)
        with os.fdopen(os.dup(fd),'a',encoding='utf-8') as out:
            out.write(f'\n[{time.strftime("%Y-%m-%dT%H:%M:%SZ",time.gmtime())}] {kind} {sha}\n')
            out.write(''.join(traceback.format_exception(error))[-8000:])
            out.flush();os.fsync(out.fileno())
    finally:os.close(fd)


def load_manifest():
    if not MANIFEST.exists():
        return {'schema':1,'profile':'Natural Professional','engine':'RawTherapee','items':{}}
    private_file(MANIFEST)
    data=json.loads(MANIFEST.read_text(encoding='utf-8'))
    require(data.get('schema')==1 and isinstance(data.get('items'),dict))
    return data


def command(args, timeout=1800):
    env={**os.environ,'OMP_NUM_THREADS':'1','OPENBLAS_NUM_THREADS':'1',
         'MAGICK_THREAD_LIMIT':'2','MAGICK_DISK_LIMIT':'2GiB',
         'MAGICK_TEMPORARY_PATH':str(STUDIO/'Working')}
    cp=subprocess.run(args,stdout=subprocess.PIPE,stderr=subprocess.PIPE,
                      text=True,timeout=timeout,env=env,check=False)
    if cp.returncode:
        raise RuntimeError(f'{Path(args[0]).name} exit {cp.returncode}: {cp.stderr[-2000:]}')
    return cp.stdout


def render_command(tool, source, output, profile=None):
    cpus=sorted(os.sched_getaffinity(0))[:2]
    require(cpus)
    prefix=['/usr/bin/taskset','-c',','.join(str(x) for x in cpus),
            '/usr/bin/ionice','-c','2','-n','7','/usr/bin/nice','-n','10']
    if tool=='rawtherapee':
        return prefix+['/usr/bin/rawtherapee-cli','-q','-p',str(profile),'-tz','-b16',
                       '-o',str(output),'-c',str(source)]
    return prefix+['/usr/bin/darktable-cli',str(source),str(output),
                   '--out-ext','jpg','--width','0','--height','0','--hq','1',
                   '--upscale','0','--core','--library',':memory:']


def percentile(histogram, fraction):
    total=sum(histogram)
    if not total:
        return 0
    target=max(1,math.ceil(total*fraction)); seen=0
    for index,count in enumerate(histogram):
        seen+=count
        if seen>=target:
            return index/255
    return 1


def qc(path, iso):
    with Image.open(path) as original:
        preview=original.convert('RGB')
        preview.thumbnail((1024,1024),Image.Resampling.LANCZOS)
        luminance=preview.convert('L')
        hist=luminance.histogram()
        p01,p50,p99=percentile(hist,.01),percentile(hist,.5),percentile(hist,.99)
        clipped_black=sum(hist[:3])/max(1,sum(hist))
        clipped_white=sum(hist[253:])/max(1,sum(hist))
        hsv=preview.convert('HSV')
        sat_mean=ImageStat.Stat(hsv).mean[1]/255
        edge=ImageStat.Stat(luminance.filter(ImageFilter.FIND_EDGES)).stddev[0]
    flags=[]
    if p50<.16:flags.append('posible_subexposicion')
    if p50>.78:flags.append('posible_sobreexposicion')
    if clipped_black>.015:flags.append('sombras_recortadas')
    if clipped_white>.015:flags.append('altas_luces_recortadas')
    if sat_mean>.72:flags.append('saturacion_alta_revision')
    if iso and iso>=3200:flags.append('ruido_iso_alto_revision')
    if edge<7:flags.append('nitidez_revision')
    return dict(p01=round(p01,4),p50=round(p50,4),p99=round(p99,4),
                clippedBlack=round(clipped_black,4),clippedWhite=round(clipped_white,4),
                saturationMean=round(sat_mean,4),edgeStd=round(edge,2),iso=iso,flags=flags,
                artisticReview='required')


def check_webp(path,limit):
    with Image.open(path,formats=['WEBP']) as image:
        require(max(image.size)<=limit and not image.getexif(),'webp limit/metadata')
        image.load()
        return image.size


def bits_per_sample(value):
    parts=str(value or '').split()
    return [int(part) for part in parts]


def photo_derivative_paths(sha):
    require(len(sha)==64 and all(c in '0123456789abcdef' for c in sha))
    return (STUDIO/'Exports/Web'/f'{sha}.webp',
            STUDIO/'Previews/Photos'/f'{sha}.webp')


def profile_for_iso(iso):
    if iso is not None and iso>=1600:
        return HIGH_PROFILE,'Auto-Matched Curve - ISO High'
    if iso is not None and iso<=400:
        return LOW_PROFILE,'Auto-Matched Curve - ISO Low'
    return BASE_PROFILE,'Auto-Matched Curve - ISO Medium'


def exif(path):
    raw=command(['/usr/bin/exiftool','-json','-n','-ISO','-Orientation','-LensModel',str(path)],60)
    data=json.loads(raw)[0]
    iso=data.get('ISO')
    return iso if isinstance(iso,(int,float)) else None


def exif_orientation(path):
    raw=command(['/usr/bin/exiftool','-json','-n','-Orientation',str(path)],60)
    value=json.loads(raw)[0].get('Orientation',1)
    try:value=int(value)
    except (ValueError,TypeError):return 1
    return value if value in range(1,9) else 1


def orientation_ops(value):
    return {1:[],2:['-flop'],3:['-rotate','180'],4:['-flip'],
            5:['-transpose'],6:['-rotate','90'],7:['-transverse'],8:['-rotate','270']}[value]


def process_one(db,row,manifest,rootfd):
    sha,name=row['sha'],row['name']
    require(len(sha)==64 and all(c in '0123456789abcdef' for c in sha))
    master=STUDIO/'Masters/Photos'/f'{sha}.tif'
    edit=STUDIO/'Edited/Photos'/f'{sha}.webp'
    alternate=STUDIO/'Projects/Darktable'/f'{sha}.jpg'
    camera=STUDIO/'Previews/Compare'/f'{sha}.camera.webp'
    profile=STUDIO/'Projects/RawTherapee'/f'{sha}.natural-professional.pp3'
    web,thumb=photo_derivative_paths(sha)
    existing=manifest['items'].get(sha)
    camera_reference=Path(existing.get('cameraReferencePath')) if existing and existing.get('cameraReferencePath') else camera
    if (existing and existing.get('sourceSha256')==sha and master.is_file() and edit.is_file()
            and alternate.is_file() and profile.is_file() and web.is_file() and thumb.is_file()
            and camera_reference.is_file() and camera_reference.resolve()==camera_reference
            and hash_file(master)==existing.get('masterSha256')
            and hash_file(edit)==existing.get('editSha256')
            and hash_file(alternate)==existing.get('darktableSha256')
            and hash_file(camera_reference)==existing.get('cameraReferenceSha256')
            and hash_file(web)==existing.get('webSha256')
            and hash_file(thumb)==existing.get('thumbSha256')):
        copy_private_derivative(web,w.BASE/f'{sha}.photo.webp',existing['webSha256'])
        copy_private_derivative(thumb,w.BASE/f'{sha}.thumb.webp',existing['thumbSha256'])
        return False
    with tempfile.TemporaryDirectory(prefix='raw-',dir=STUDIO/'Working') as folder:
        work=Path(folder);source=work/'source.ARW';rawmaster=work/'master.tif';rawedit=work/'edited.webp'
        with w.opened(rootfd,name) as incoming,source.open('xb') as staged:
            before=os.fstat(incoming.fileno());h=hashlib.sha256();size=0
            while chunk:=incoming.read(1024*1024):staged.write(chunk);h.update(chunk);size+=len(chunk)
            staged.flush();os.fsync(staged.fileno())
            after=os.fstat(incoming.fileno())
        require(h.hexdigest()==sha and size==row['bytes'] and before.st_ino==after.st_ino
                and before.st_size==after.st_size,'source sha changed')
        os.chmod(source,0o600)
        require(source.read_bytes()[:4]!=b'\x00\x05\x16\x07','AppleDouble is not RAW')
        iso=exif(source)
        source_orientation=exif_orientation(source)
        profile_source,profile_source_name=profile_for_iso(iso)
        ref=subprocess.run(['/usr/bin/exiftool','-b','-JpgFromRaw',str(source)],
                           stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=60,check=False)
        if ref.returncode or not ref.stdout:
            ref=subprocess.run(['/usr/bin/exiftool','-b','-PreviewImage',str(source)],
                               stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=60,check=False)
        camera_tmp=work/'camera.webp'
        if ref.returncode==0 and ref.stdout:
            camera_jpg=work/'camera.jpg';camera_jpg.write_bytes(ref.stdout);os.chmod(camera_jpg,0o600)
            command(['/usr/bin/convert',str(camera_jpg),*orientation_ops(source_orientation),'-strip','-resize','960x960>',
                     '-quality','84',str(camera_tmp)],120)
            require(check_webp(camera_tmp,960),'camera reference invalid')
        if not profile.exists():
            shutil.copyfile(profile_source,profile.with_name(profile.name+'.tmp'))
            os.chmod(profile.with_name(profile.name+'.tmp'),0o600)
            os.replace(profile.with_name(profile.name+'.tmp'),profile)
        else:
            private_file(profile)
        # Full-resolution 16-bit TIFF is decoded from the ARW mosaic by RawTherapee.
        command(render_command('rawtherapee',source,rawmaster,profile))
        require(rawmaster.is_file() and rawmaster.stat().st_size>1000000,'raw master missing')
        probe=json.loads(command(['/usr/bin/exiftool','-json','-n','-FileType','-ImageWidth',
                                  '-ImageHeight','-BitsPerSample',str(rawmaster)],60))[0]
        master_bits=bits_per_sample(probe.get('BitsPerSample'))
        require(probe.get('FileType')=='TIFF' and bool(master_bits) and min(master_bits)>=16
                and probe.get('ImageWidth',0)>0 and probe.get('ImageHeight',0)>0,'master is not 16-bit TIFF')
        q=qc(rawmaster,iso)
        # The technical exposure check records flags; aesthetic judgment stays human.
        command(['/usr/bin/convert',str(rawmaster),'-resize','1920x1920>','-strip',
                 '-quality','92',str(rawedit)],600)
        require(rawedit.is_file() and rawedit.stat().st_size>100000,'edited photo missing')
        # A separate Darktable decode is retained as a private comparison candidate.
        outdir=work/'darktable';outdir.mkdir(mode=0o700)
        command(render_command('darktable',source,outdir),1800)
        candidates=sorted(outdir.glob('*.jpg'))
        require(len(candidates)==1 and candidates[0].is_file(),'Darktable comparison missing')
        # Derivative and thumbnail are both made from the RawTherapee 16-bit RAW master.
        rawweb=work/'web.webp';rawthumb=work/'thumb.webp'
        command(['/usr/bin/convert',str(rawmaster),'-auto-orient','-strip','-resize','1920x1920>',
                 '-quality','91',str(rawweb)],600)
        command(['/usr/bin/convert',str(rawmaster),'-auto-orient','-strip','-resize','480x480>',
                 '-quality','86',str(rawthumb)],600)
        require(check_webp(rawweb,1920) and check_webp(rawthumb,480),'web derivative validation')
        require(not web.exists() and not web.is_symlink() and not thumb.exists() and not thumb.is_symlink(),
                'existing DAM derivative requires review')
        with w.opened(rootfd,name) as verify:
            require(w.digest(verify)==sha,'source changed after RAW render')
        for temp,target,variant in ((rawmaster,master,'raw-master'),(rawedit,edit,'raw-edit'),
                                    (candidates[0],alternate,'darktable-candidate')):
            replace_private(temp,target,sha,variant)
        if camera_tmp.exists():
            replace_private(camera_tmp,camera,sha,'camera-reference')
        replace_private(rawweb,web,sha,'web-derivative')
        replace_private(rawthumb,thumb,sha,'thumbnail')
        copy_private_derivative(web,w.BASE/f'{sha}.photo.webp',hash_file(web))
        copy_private_derivative(thumb,w.BASE/f'{sha}.thumb.webp',hash_file(thumb))
        record=dict(sourceSha256=sha,sourceBytes=size,sourceRelativeName=name,
            engine='RawTherapee 5.12',profile='Natural Professional',
            profileSource=profile_source_name,
            profilePath=str(profile),masterPath=str(master),editPath=str(edit),
            webPath=str(web),thumbnailPath=str(thumb),
            darktablePath=str(alternate),cameraReferencePath=str(camera) if camera.exists() else None,
            darktableEngine='Darktable 5.4.1 default RAW pipeline',
            masterSha256=hash_file(master),editSha256=hash_file(edit),
            darktableSha256=hash_file(alternate),webSha256=hash_file(web),
            thumbSha256=hash_file(thumb),cameraReferenceSha256=hash_file(camera) if camera.exists() else None,
            width=probe['ImageWidth'],height=probe['ImageHeight'],
            sourceOrientation=source_orientation,
            masterBits=master_bits,qc=q,rights='pending',editorial='pending',
            publishable=False,completedUtc=time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()))
        manifest['items'][sha]=record
        atomic_json(MANIFEST,manifest)
        with db:
            db.execute("UPDATE jobs SET status='done',meta=? WHERE sha=? AND profile=720",
                       (json.dumps({'w':probe['ImageWidth'],'h':probe['ImageHeight'],
                                    'FileType':'ARW','shape':w.orientation(probe['ImageWidth'],probe['ImageHeight']),
                                    'duration':0}),sha))
            db.execute("INSERT INTO audit(event,sha,detail) VALUES('raw-developed',?,?)",(sha,
                json.dumps(dict(masterBytes=master.stat().st_size,webBytes=web.stat().st_size,
                                qcFlags=q['flags']))))
    return True


def process_raw(db):
    setup();manifest=load_manifest();rootfd=w.source();made=checked=blocked=0
    try:
        rows=db.execute("""SELECT f.name,f.sha,f.bytes FROM files f JOIN jobs j USING(sha)
            LEFT JOIN managed m USING(name,sha) WHERE f.present AND NOT f.duplicate
            AND lower(substr(f.name,length(f.name)-3))='.arw'
            AND coalesce(m.state,'active') IN ('active','excluded') AND j.profile=720
            AND j.status!='done' ORDER BY f.bytes""").fetchall()
        pending=len(rows)
        for row in rows[:1]:
            try:
                if process_one(db,row,manifest,rootfd):made+=1
                else:
                    checked+=1
                    with db:
                        db.execute("UPDATE jobs SET status='done' WHERE sha=? AND profile=720",
                                   (row['sha'],))
            except (OSError,ValueError,TypeError,KeyError,AttributeError,RuntimeError,subprocess.SubprocessError) as error:
                blocked+=1
                diagnostic('RAW',row['sha'],error)
                with db:
                    db.execute("UPDATE jobs SET status='error' WHERE sha=? AND profile=720",(row['sha'],))
                    db.execute("INSERT INTO audit(event,sha,detail) VALUES('raw-review',?,?)",
                               (row['sha'],type(error).__name__))
                if blocked:
                    raise RuntimeError('RAW development stopped safely; see private per-SHA audit') from error
    finally:
        os.close(rootfd)
    return dict(summary=f'{made} revelado RAW 16-bit · {pending} por procesar al inicio · {blocked} bloqueados',
                more=pending>1)


SIGNATURE_NAME='Cheo Smoke Signature Look'
SIGNATURE_VERSION='0.1-review'
SIGNATURE_PHOTO_FILTER=(
    '-channel','R','-evaluate','Multiply','0.985',
    '-channel','G','-evaluate','Multiply','1.000',
    '-channel','B','-evaluate','Multiply','1.025','+channel',
    '-sigmoidal-contrast','3x50%','-modulate','101,94,100')
SIGNATURE_VIDEO_FILTER=(
    "scale=w='min(iw,1280)':h='min(ih,720)':force_original_aspect_ratio=decrease:force_divisible_by=2,"
    'eq=contrast=1.04:brightness=0.005:saturation=0.94,'
    'colorbalance=rs=-0.008:gs=0:bs=0.025:rm=-0.005:gm=0:bm=0.010:rh=0.012:gh=0.003:bh=-0.004')


def signature_spec():
    return dict(name=SIGNATURE_NAME,version=SIGNATURE_VERSION,
        photo='16-bit TIFF master; downsample without enlargement to max 1920 px, then R×0.985 G×1.000 B×1.025; sigmoid contrast 3 at midpoint 50%; brightness 101%; saturation 94%; WebP',
        video='H.264 master; Rec.709 preserved; contrast 1.04; brightness +0.005; saturation 0.94; restrained cool shadows/warm highlights; max 1280×720; AAC copied when present')


def signature_target(item):
    sha=item['sourceSha256'];kind='video' if item.get('videoCodec') else 'photo'
    folder=STUDIO/'Edited'/('Videos' if kind=='video' else 'Photos')
    return folder/f"{sha}.signature.{'mp4' if kind=='video' else 'webp'}"


def validate_signature(path,item):
    private_file(path)
    kind='video' if item.get('videoCodec') else 'photo'
    if kind=='photo':
        dims=check_webp(path,1920)
        require(dims[0]<=item['width'] and dims[1]<=item['height'],'signature photo enlarged')
        return
    original=json.loads(subprocess.run(['/usr/bin/ffprobe','-v','error','-show_streams','-show_format',
        '-of','json',item['masterPath']],capture_output=True,text=True,timeout=60,check=True).stdout)
    verify=json.loads(subprocess.run(['/usr/bin/ffprobe','-v','error','-show_streams','-show_format',
        '-of','json',str(path)],capture_output=True,text=True,timeout=60,check=True).stdout)
    out=next(s for s in verify['streams'] if s.get('codec_type')=='video')
    source=next(s for s in original['streams'] if s.get('codec_type')=='video')
    require(out.get('codec_name')=='h264' and out.get('pix_fmt')=='yuv420p'
            and max(out['width'],out['height'])<=1280
            and out['width']<=source['width'] and out['height']<=source['height'],
            'signature video invalid')
    require(abs(float(verify['format']['duration'])-float(original['format']['duration']))<0.75,
            'signature duration mismatch')
    subprocess.run(['/usr/bin/ffmpeg','-nostdin','-v','error','-i',str(path),'-f','null','-'],
                   stdout=subprocess.DEVNULL,stderr=subprocess.PIPE,timeout=7200,check=True)


def signature_one(item):
    sha=item['sourceSha256'];kind='video' if item.get('videoCodec') else 'photo'
    source=Path(item['masterPath'] if kind=='photo' else item['masterPath'])
    private_file(source)
    expected=item.get('masterSha256')
    require(expected and hash_file(source)==expected,'source master hash mismatch')
    target=signature_target(item)
    current=item.get('signatureSha256')
    if target.exists() or target.is_symlink():
        require(not target.is_symlink(),'signature output symlink rejected')
        validate_signature(target,item)
        actual=hash_file(target)
        require(not current or actual==current,'signature output hash changed')
        item['signaturePath']=str(target);item['signatureSha256']=actual
        item['signatureStyle']=signature_spec();item['signatureReview']='required'
        if not current:item['signatureRecoveredAfterPause']=True
        return False
    require(shutil.disk_usage(STUDIO).free>=10*1024*MiB,'creative storage reserve')
    temporary=STUDIO/'Working'/f"{sha}.signature.tmp.{'mp4' if kind=='video' else 'webp'}"
    if temporary.exists() or temporary.is_symlink():
        private_file(temporary)
        require(temporary.parent==STUDIO/'Working' and temporary.name==f"{sha}.signature.tmp.{'mp4' if kind=='video' else 'webp'}")
        temporary.unlink()
    if kind=='photo':
        command(['/usr/bin/convert',str(source),'-auto-orient','-resize','1920x1920>',
                 *SIGNATURE_PHOTO_FILTER,'-strip','-quality','92',str(temporary)],600)
        dims=check_webp(temporary,1920)
        require(dims[0]<=item['width'] and dims[1]<=item['height'],'signature photo enlarged')
    else:
        info=json.loads(subprocess.run(['/usr/bin/ffprobe','-v','error','-show_streams','-show_format',
             '-of','json',str(source)],capture_output=True,text=True,timeout=60,check=True).stdout)
        original=next(s for s in info['streams'] if s.get('codec_type')=='video')
        audio=next((s for s in info['streams'] if s.get('codec_type')=='audio'),None)
        args=['/usr/bin/ffmpeg','-nostdin','-hide_banner','-v','error','-y','-threads','2','-filter_threads','2',
             '-i',str(source),'-map','0:v:0','-map','0:a:0?','-map_metadata','-1','-map_chapters','-1',
             '-vf',SIGNATURE_VIDEO_FILTER,'-c:v','libx264','-preset','medium','-crf','18','-threads','2',
             '-pix_fmt','yuv420p','-profile:v','high','-movflags','+faststart']
        args += ['-c:a','copy'] if audio and audio.get('codec_name')=='aac' else (['-c:a','aac','-b:a','192k'] if audio else [])
        args += ['-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-color_range','tv',str(temporary)]
        subprocess.run(args,capture_output=True,timeout=7200,check=True,env={**os.environ,'OMP_NUM_THREADS':'2'})
        verify=json.loads(subprocess.run(['/usr/bin/ffprobe','-v','error','-show_streams','-show_format',
             '-of','json',str(temporary)],capture_output=True,text=True,timeout=60,check=True).stdout)
        out=next(s for s in verify['streams'] if s.get('codec_type')=='video')
        require(out.get('codec_name')=='h264' and out.get('pix_fmt')=='yuv420p'
                and max(out['width'],out['height'])<=1280
                and (not audio or any(s.get('codec_name')=='aac' for s in verify['streams'] if s.get('codec_type')=='audio')),
                'signature video invalid')
        require(abs(float(verify['format']['duration'])-float(info['format']['duration']))<0.75,
                'signature duration mismatch')
        validate_signature(temporary,item)
    os.chmod(temporary,0o600)
    derivative_hash=hash_file(temporary)
    require(derivative_hash!=expected,'signature variant unexpectedly identical to master')
    os.link(temporary,target,follow_symlinks=False)
    temporary.unlink()
    private_file(target)
    item['signaturePath']=str(target)
    item['signatureSha256']=derivative_hash
    item['signatureStyle']=signature_spec()
    item['signatureReview']='required'
    return True


def process_signature_variants():
    setup();manifest=load_manifest();made=checked=0
    authorized=w.owner_authorized_hashes(w.load_owner_policy())
    preset=STUDIO/'Presets/cheo-smoke-signature-look-v0.1.json'
    value=signature_spec()
    if preset.exists() or preset.is_symlink():
        private_file(preset)
        require(json.loads(preset.read_text())==value,'Signature preset differs; manual review required')
    else:
        atomic_json(preset,value)
    items=[item for item in manifest['items'].values()
           if item.get('sourceSha256') in authorized and item.get('editPath') and item.get('masterPath')]
    require(len(items)<=30,'unexpected candidate count')
    for item in items:
        try:
            if signature_one(item):made+=1
            else:checked+=1
            atomic_json(MANIFEST,manifest)
        except (OSError,ValueError,TypeError,KeyError,AttributeError,RuntimeError,subprocess.SubprocessError) as error:
            diagnostic('SIGNATURE',item.get('sourceSha256','unknown'),error)
            raise RuntimeError('Signature variant stopped safely; see private per-SHA audit') from error
    atomic_json(MANIFEST,manifest)
    return f'{made} alternativas Signature Look generadas · {checked} ya verificadas · {len(items)} piezas autorizadas; revisión artística pendiente'


def watermark_target(sha,variant,video):
    folder=STUDIO/'Watermarked'/('Videos' if video else 'Photos')
    profile=watermark_profile.load_policy()
    return folder/f"{sha}.{variant}.{profile['profileId']}.marked.{'mp4' if video else 'webp'}"


def ensure_watermark_dirs():
    root=STUDIO/'Watermarked'
    if not root.exists():root.mkdir(mode=0o700)
    private_file_dir(root)
    for kind in ('Photos','Videos'):
        folder=root/kind
        if not folder.exists():folder.mkdir(mode=0o700)
        private_file_dir(folder)


def private_file_dir(path):
    st=path.lstat()
    require(stat.S_ISDIR(st.st_mode) and not stat.S_ISLNK(st.st_mode)
            and st.st_uid==os.getuid() and not st.st_mode&0o077,'watermark directory unsafe')
    require(path.resolve(strict=True).is_relative_to(STUDIO.resolve(strict=True)),
            'watermark path escaped Studio')


def watermark_manifest():
    path=WATERMARK_MANIFEST
    profile=watermark_profile.load_policy()
    if not path.exists():return {'schema':2,'profileId':profile['profileId'],'text':profile['text'],'items':{}}
    private_file(path)
    data=json.loads(path.read_text(encoding='utf-8'))
    require(data.get('schema')==2 and data.get('profileId')==profile['profileId']
            and data.get('text')==profile['text']
            and isinstance(data.get('items'),dict),'watermark manifest invalid')
    return data


def watermark_source(item,variant):
    video=bool(item.get('videoCodec'))
    require(variant in ('natural','signature','sony-ST','scinetone'),'watermark variant invalid')
    if variant=='sony-ST':
        require(not video,'Sony ST is a photo variant')
        key='web'
    elif variant=='scinetone':
        require(video,'S-Cinetone is a video variant')
        manifest_path=STUDIO/'Reports/s-cinetone-manifest.json'
        private_file(manifest_path)
        data=json.loads(manifest_path.read_text(encoding='utf-8'))
        row=data.get('items',{}).get(item.get('sourceSha256'),{})
        require(data.get('officialSonyProfile') is False and row.get('sourceSha256')==item.get('sourceSha256')
                and row.get('sourceMasterSha256')==item.get('masterSha256')
                and row.get('private') is True and row.get('published') is False,
                'S-Cinetone provenance mismatch')
        path=Path(row.get('path',''));expected=row.get('outputSha256')
        require(isinstance(expected,str) and len(expected)==64 and all(c in '0123456789abcdef' for c in expected),
                'S-Cinetone output digest invalid')
        key=None
    else:
        key='signature' if variant=='signature' else 'edit'
    if key is not None:
        path=Path(item.get(key+'Path',''));expected=item.get(key+'Sha256')
    require(path.is_absolute() and path.resolve(strict=True).is_relative_to(STUDIO.resolve(strict=True)),
            'watermark input outside Studio')
    private_file(path)
    require(isinstance(expected,str) and hash_file(path)==expected,'watermark input hash mismatch')
    return path,expected


def verify_watermarked(path,item,source,video):
    private_file(path)
    if not video:
        dims=check_webp(path,1920)
        source_dims=check_webp(source,1920)
        require(dims==source_dims and dims[0]<=item['width'] and dims[1]<=item['height'],
                'watermarked photo size invalid')
        return
    info=json.loads(subprocess.run(['/usr/bin/ffprobe','-v','error','-show_streams','-show_format',
        '-of','json',str(path)],capture_output=True,text=True,timeout=60,check=True).stdout)
    original=json.loads(subprocess.run(['/usr/bin/ffprobe','-v','error','-show_streams','-show_format',
        '-of','json',str(source)],capture_output=True,text=True,timeout=60,check=True).stdout)
    out=next(s for s in info['streams'] if s.get('codec_type')=='video')
    src=next(s for s in original['streams'] if s.get('codec_type')=='video')
    source_audio=next((s for s in original['streams'] if s.get('codec_type')=='audio'),None)
    output_audio=next((s for s in info['streams'] if s.get('codec_type')=='audio'),None)
    require(out.get('codec_name')=='h264' and out.get('pix_fmt')=='yuv420p'
            and out['width']<=src['width'] and out['height']<=src['height'],
            'watermarked video codec or size invalid')
    require(not source_audio or output_audio and output_audio.get('codec_name')=='aac',
            'watermarked video audio invalid')
    require(abs(float(info['format']['duration'])-float(original['format']['duration']))<0.75,
            'watermarked video duration mismatch')
    subprocess.run(['/usr/bin/ffmpeg','-nostdin','-v','error','-threads','2','-i',str(path),'-f','null','-'],
                   stdout=subprocess.DEVNULL,stderr=subprocess.PIPE,timeout=7200,check=True)


def watermark_one(sha,item,variant,data,label):
    profile=watermark_profile.load_policy()
    font_path=watermark_profile.resolve_font(profile)
    require(label==profile['text'],'watermark text mismatch')
    font_hash=hash_file(font_path)
    source,source_hash=watermark_source(item,variant)
    video=bool(item.get('videoCodec'))
    target=watermark_target(sha,variant,video)
    key=f'{sha}:{variant}';prior=data['items'].get(key)
    if target.exists() or target.is_symlink():
        require(not target.is_symlink() and prior is not None,'unindexed watermark output exists')
        private_file(target);actual=hash_file(target)
        require(prior.get('sourceSha256')==source_hash and prior.get('outputSha256')==actual
                and prior.get('text')==label and prior.get('profileId')==profile['profileId']
                and prior.get('fontSha256')==font_hash
                and prior.get('state')=='verified-private-candidate','watermark output changed')
        # A recorded output is fully decoded before manifest commit. Its pinned
        # SHA-256 is sufficient on resume and avoids repeatedly decoding videos.
        return False
    require(shutil.disk_usage(STUDIO).free>=10*1024*MiB,'creative storage reserve')
    work=STUDIO/'Working'/f"{sha}.{variant}.watermark.tmp.{'mp4' if video else 'webp'}"
    layer=STUDIO/'Working'/f'{sha}.{variant}.watermark.png'
    if work.exists() or work.is_symlink():
        private_file(work);work.unlink()
    if layer.exists() or layer.is_symlink():
        private_file(layer);layer.unlink()
    from credits import overlay
    try:
        if not video:
            with Image.open(source,formats=['WEBP']) as image:
                image.load();base=image.convert('RGBA')
                base.alpha_composite(overlay(*base.size,label,background=base))
                base.save(work,format='WEBP',quality=92,method=5,exif=b'',xmp=b'')
        else:
            source_info=json.loads(subprocess.run(['/usr/bin/ffprobe','-v','error','-show_streams','-show_format',
                '-of','json',str(source)],capture_output=True,text=True,timeout=60,check=True).stdout)
            stream=next(s for s in source_info['streams'] if s.get('codec_type')=='video')
            audio=next((s for s in source_info['streams'] if s.get('codec_type')=='audio'),None)
            overlay(stream['width'],stream['height'],label).save(layer,format='PNG')
            os.chmod(layer,0o600)
            args=['/usr/bin/ffmpeg','-nostdin','-hide_banner','-v','error','-y','-threads','2',
                '-filter_threads','2','-i',str(source),'-loop','1','-framerate','30','-i',str(layer),
                '-filter_complex_threads','1','-filter_complex','[0:v][1:v]overlay=0:0:format=auto:shortest=1,format=yuv420p[v]',
                '-map','[v]','-map','0:a:0?','-map_metadata','-1','-map_chapters','-1','-c:v','libx264',
                '-threads','2','-preset','veryfast','-crf','20','-pix_fmt','yuv420p','-movflags','+faststart']
            args+=['-c:a','copy'] if audio and audio.get('codec_name')=='aac' else (['-c:a','aac','-b:a','192k'] if audio else [])
            for field,flag in (('color_primaries','-color_primaries'),('color_transfer','-color_trc'),
                               ('color_space','-colorspace'),('color_range','-color_range')):
                if stream.get(field):args += [flag,str(stream[field])]
            args += ['-shortest',str(work)]
            subprocess.run(args,capture_output=True,timeout=7200,check=True,
                           env={**os.environ,'OMP_NUM_THREADS':'2'})
        os.chmod(work,0o600);private_file(work)
        verify_watermarked(work,item,source,video)
        output_hash=hash_file(work)
        used=sum(entry.stat().st_size for folder in (STUDIO/'Watermarked/Photos',STUDIO/'Watermarked/Videos')
                 for entry in folder.iterdir() if entry.is_file() and not entry.is_symlink())
        require(used+work.stat().st_size<=20*1024*MiB,'watermark storage cap')
        require(output_hash!=source_hash,'watermark output identical to source')
        data['items'][key]={'sha':sha,'variant':variant,'sourceSha256':source_hash,
            'outputPath':str(target),'outputSha256':output_hash,'text':label,
            'profileId':profile['profileId'],'fontSha256':font_hash,
            'state':'verified-private-candidate','reviewRequired':False if variant in ('sony-ST','scinetone') else True,
            'rightsChanged':False,'editorialChanged':False,'published':False,
            'completedUtc':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime())}
        atomic_json(WATERMARK_MANIFEST,data)
        try:os.link(work,target,follow_symlinks=False)
        except FileExistsError:
            private_file(target)
            require(hash_file(target)==output_hash,'watermark target collision')
        work.unlink()
        private_file(target);require(hash_file(target)==output_hash,'watermark link digest mismatch')
        return True
    finally:
        for temporary in (work,layer):
            if temporary.exists() and not temporary.is_symlink():temporary.unlink()


def process_watermark_candidates():
    profile=watermark_profile.load_policy()
    watermark_profile.resolve_font(profile)
    ensure_watermark_dirs()
    identity=json.loads(IDENTITY.read_text(encoding='utf-8'))
    require(identity=={'brand':'TBC Our Company','artist':'Cheo Smoke','instagram':'@cheosmoke'},
            'art credit identity mismatch')
    label=profile['text']
    policy=w.load_owner_policy()
    require(policy is not None,'owner publication declaration unavailable')
    declared=w.owner_authorized_hashes(policy)
    with w.connect() as db:
        states={row[0]:row[1:] for row in db.execute('''SELECT sha,rights,editorial,visibility,duplicate
            FROM files WHERE present=1''')}
    data=watermark_manifest();made=checked=0
    for sha,item in load_manifest()['items'].items():
        if sha not in declared:
            continue
        require(item.get('sourceSha256')==sha and isinstance(item.get('editSha256'),str),
                'creative item incomplete')
        state=states.get(sha)
        require(sha in declared and state==('approved','approved','private',0),
                'owner declaration or private source state mismatch')
        variants=['natural','signature','sony-ST' if not item.get('videoCodec') else 'scinetone']
        for variant in variants:
            if variant=='signature' and not item.get('signaturePath'):continue
            made+=int(watermark_one(sha,item,variant,data,label));checked+=1
            atomic_json(WATERMARK_MANIFEST,data)
    return f'{checked} copias verificadas · {made} generadas · crédito incrustado · privadas · publicación web autorizada por declaración de propietario'


def probe_fd(fd):
    src=f'/proc/self/fd/{fd}'
    raw=w.run('/usr/bin/ffprobe','-v','error','-protocol_whitelist','file','-f','mov',
              '-show_streams','-show_format','-of','json',src,fd=fd)
    data=json.loads(raw)
    video=next(s for s in data['streams'] if s.get('codec_type')=='video')
    audio=next((s for s in data['streams'] if s.get('codec_type')=='audio'),None)
    return data,video,audio


def ffmpeg_fd(args,fd,timeout=7200):
    env={**os.environ,'OMP_NUM_THREADS':'2','OPENBLAS_NUM_THREADS':'1'}
    cp=subprocess.run(args,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=timeout,
                      env=env,pass_fds=(fd,),check=False)
    if cp.returncode:
        tail=cp.stderr[-4000:].decode('utf-8','replace')
        raise RuntimeError(f'ffmpeg exit {cp.returncode}: {tail}')


def color_pipeline(video):
    transfer=str(video.get('color_transfer') or '').lower()
    primaries=str(video.get('color_primaries') or '').lower()
    matrix=str(video.get('color_space') or '').lower()
    range_name=str(video.get('color_range') or '').lower()
    if transfer in ('smpte2084','arib-std-b67') and primaries=='bt2020' and matrix in ('bt2020nc','bt2020c'):
        return ('zscale=t=linear:npl=100,format=gbrpf32le,tonemap=tonemap=hable:desat=0,'
                'zscale=p=bt709:t=bt709:m=bt709:r=tv,format=yuv420p'), 'HDR→SDR Rec.709 (tags BT.2020/PQ-HLG confirmados)', 'bt709'
    if transfer in ('bt709','iec61966-2-1') and primaries=='bt709' and matrix=='bt709':
        base='eq=contrast=1.02:saturation=1.015'
        if range_name=='pc':
            base+=',zscale=rangein=full:range=limited,format=yuv420p'
        return base, 'ajuste SDR suave · Rec.709 conservado', 'bt709'
    if transfer in ('smpte170m','bt470bg') and primaries in ('smpte170m','bt470bg') and matrix in ('smpte170m','bt470bg'):
        return 'zscale=p=bt709:t=bt709:m=bt709:r=tv,eq=contrast=1.015:saturation=1.01,format=yuv420p', 'SDR legado→Rec.709 (metadatos completos)', 'bt709'
    return 'format=yuv420p', 'perfil ausente o no concluyente · conversión de color omitida', None


def process_video_one(db,row,manifest,rootfd):
    sha,name=row['sha'],row['name']
    require(len(sha)==64 and all(c in '0123456789abcdef' for c in sha))
    master=STUDIO/'Masters/Videos'/f'{sha}.mp4'
    edit=STUDIO/'Edited/Videos'/f'{sha}.mp4'
    compare_original=STUDIO/'Previews/Compare'/f'{sha}.camera.jpg'
    compare_edited=STUDIO/'Previews/Compare'/f'{sha}.graded.jpg'
    web=w.BASE/f'{sha}.720.mp4';thumb=w.BASE/f'{sha}.thumb.webp'
    record=manifest['items'].get(sha)
    if (record and record.get('sourceSha256')==sha and master.is_file() and edit.is_file()
            and web.is_file() and thumb.is_file() and compare_original.is_file() and compare_edited.is_file()
            and hash_file(master)==record.get('masterSha256') and hash_file(edit)==record.get('editSha256')
            and hash_file(web)==record.get('webSha256') and hash_file(thumb)==record.get('thumbSha256')):
        return False
    with w.opened(rootfd,name) as incoming:
        before=os.fstat(incoming.fileno());actual=w.digest(incoming)
        require(actual==sha and before.st_size==row['bytes'],'video source sha changed')
        data,video,audio=probe_fd(incoming.fileno())
        width,height=int(video['width']),int(video['height'])
        duration=float(data['format']['duration'])
        require(width>0 and height>0 and duration>0,'invalid video dimensions or duration')
        grade,grade_description,target_profile=color_pipeline(video)
        target_master=STUDIO/'Working'/f'{sha}.master.tmp.mp4'
        master_ready=False
        if master.is_file() and edit.is_file() and not master.is_symlink() and not edit.is_symlink():
            private_file(master);private_file(edit)
            if hash_file(master)==hash_file(edit):
                try:
                    saved=json.loads(subprocess.run(['/usr/bin/ffprobe','-v','error','-show_streams',
                       '-show_format','-of','json',str(master)],capture_output=True,text=True,
                       timeout=60,check=True).stdout)
                    saved_v=next(s for s in saved['streams'] if s.get('codec_type')=='video')
                    master_ready=(saved_v.get('codec_name')=='h264' and saved_v.get('pix_fmt')=='yuv420p'
                        and max(saved_v['width'],saved_v['height'])<=1920
                        and min(saved_v['width'],saved_v['height'])<=1080
                        and abs(float(saved['format']['duration'])-duration)<.75)
                    if master_ready:
                        subprocess.run(['/usr/bin/ffmpeg','-nostdin','-v','error','-i',str(master),
                            '-f','null','-'],stdout=subprocess.DEVNULL,stderr=subprocess.PIPE,
                            timeout=7200,check=True)
                except (ValueError,KeyError,StopIteration,subprocess.SubprocessError):
                    master_ready=False
        if not master_ready:
            filters=grade+",scale=w='min(iw,1920)':h='min(ih,1080)':force_original_aspect_ratio=decrease:force_divisible_by=2"
            ff=['/usr/bin/taskset','-c',','.join(str(x) for x in sorted(os.sched_getaffinity(0))[:2]),
                '/usr/bin/ionice','-c','2','-n','7','/usr/bin/nice','-n','10','/usr/bin/ffmpeg',
                '-nostdin','-hide_banner','-v','error','-y','-threads','2','-filter_threads','2',
                '-protocol_whitelist','file','-f','mov','-i',f'/proc/self/fd/{incoming.fileno()}',
                '-map','0:v:0','-map','0:a:0?','-map_metadata','-1','-map_chapters','-1',
                '-vf',filters,'-c:v','libx264','-preset','slow','-crf','18','-threads','2',
                '-pix_fmt','yuv420p','-profile:v','high','-movflags','+faststart']
            if audio:
                ff += ['-c:a','copy' if audio.get('codec_name')=='aac' else 'aac','-b:a','256k']
            if target_profile:
                ff += ['-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-color_range','tv']
            ff += [str(target_master)]
            ffmpeg_fd(ff,incoming.fileno())
            require(target_master.is_file() and target_master.stat().st_size>100000,'video master missing')
            replace_private(target_master,master,sha,'video-master')
        if not edit.exists() or hash_file(edit)!=hash_file(master):
            staged_edit=STUDIO/'Working'/f'{sha}.edit.tmp.mp4'
            shutil.copyfile(master,staged_edit);os.chmod(staged_edit,0o600)
            replace_private(staged_edit,edit,sha,'video-edit')
        with w.opened(rootfd,name) as verify:
            require(w.digest(verify)==sha,'video source changed after edit')
        # A separate, smaller rendition replaces only a backed-up private legacy derivative.
        scale="scale=w='min(iw,1280)':h='min(ih,720)':force_original_aspect_ratio=decrease:force_divisible_by=2"
        staged_web=STUDIO/'Working'/f'{sha}.720.tmp.mp4'
        ff2=['/usr/bin/taskset','-c',','.join(str(x) for x in sorted(os.sched_getaffinity(0))[:2]),
             '/usr/bin/ionice','-c','2','-n','7','/usr/bin/nice','-n','10','/usr/bin/ffmpeg',
             '-nostdin','-hide_banner','-v','error','-y','-threads','2','-filter_threads','2',
             '-i',str(master),'-map','0:v:0','-map','0:a:0?','-map_metadata','-1',
             '-vf',scale,'-c:v','libx264','-preset','medium','-crf','21','-threads','2',
             '-pix_fmt','yuv420p','-profile:v','high','-movflags','+faststart']
        if audio:ff2+=['-c:a','aac','-b:a','192k']
        ff2 += [str(staged_web)];subprocess.run(ff2,stdout=subprocess.PIPE,stderr=subprocess.PIPE,
             timeout=7200,check=True,env={**os.environ,'OMP_NUM_THREADS':'2'})
        info_web=json.loads(subprocess.run(['/usr/bin/ffprobe','-v','error','-show_streams','-show_format',
             '-of','json',str(staged_web)],capture_output=True,text=True,timeout=60,check=True).stdout)
        web_video=next(s for s in info_web['streams'] if s.get('codec_type')=='video')
        require(web_video.get('codec_name')=='h264' and web_video.get('pix_fmt')=='yuv420p'
                and max(web_video['width'],web_video['height'])<=1280
                and abs(float(info_web['format']['duration'])-duration)<.75,'web video invalid')
        staged_thumb=STUDIO/'Working'/f'{sha}.thumb.tmp.webp'
        ffthumb=['/usr/bin/ffmpeg','-nostdin','-hide_banner','-v','error','-y','-threads','2',
                 '-i',str(staged_web),'-frames:v','1','-vf','scale=w=480:h=480:force_original_aspect_ratio=decrease',
                 '-c:v','libwebp','-quality','86',str(staged_thumb)]
        subprocess.run(ffthumb,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=180,
                       check=True,env={**os.environ,'OMP_NUM_THREADS':'1'})
        require(check_webp(staged_thumb,480),'video thumbnail invalid')
        replace_private(staged_web,web,sha,'video-web-derivative')
        replace_private(staged_thumb,thumb,sha,'video-thumbnail')
        frame_time=min(max(duration*.5,0),max(0,duration-.1))
        for path,video_path in ((compare_original,f'/proc/self/fd/{incoming.fileno()}'),
                                 (compare_edited,str(master))):
            temp=path.with_name(path.name+'.tmp.jpg')
            args=['/usr/bin/ffmpeg','-nostdin','-hide_banner','-v','error','-y','-threads','2',
                  '-ss',str(frame_time),'-i',video_path,'-frames:v','1','-vf','scale=960:-2',
                  '-q:v','3',str(temp)]
            subprocess.run(args,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=120,
                           check=True,pass_fds=(incoming.fileno(),) if 'proc/self/fd' in video_path else (),
                           env={**os.environ,'OMP_NUM_THREADS':'1'})
            os.chmod(temp,0o600);replace_private(temp,path,sha,'comparison-frame')
        info=json.loads(subprocess.run(['/usr/bin/ffprobe','-v','error','-show_streams','-show_format',
              '-of','json',str(master)],capture_output=True,text=True,timeout=60,check=True).stdout)
        outv=next(s for s in info['streams'] if s.get('codec_type')=='video')
        require(outv.get('codec_name')=='h264' and outv.get('pix_fmt')=='yuv420p'
                and max(outv['width'],outv['height'])<=1920 and min(outv['width'],outv['height'])<=1080,
                'video output codec/dimensions invalid')
        require(abs(float(info['format']['duration'])-duration)<.75,'video duration mismatch')
        # Decode complete output to null to catch damaged streams before marking it ready.
        subprocess.run(['/usr/bin/ffmpeg','-nostdin','-v','error','-i',str(master),'-f','null','-'],
                       stdout=subprocess.DEVNULL,stderr=subprocess.PIPE,timeout=7200,check=True)
        entry=dict(sourceSha256=sha,sourceBytes=row['bytes'],sourceRelativeName=name,
            sourceProfile=dict(primaries=video.get('color_primaries'),transfer=video.get('color_transfer'),
                               matrix=video.get('color_space'),range=video.get('color_range')),
            colorAction=grade_description,masterPath=str(master),editPath=str(edit),
            originalComparePath=str(compare_original),editedComparePath=str(compare_edited),
            masterSha256=hash_file(master),editSha256=hash_file(edit),webSha256=hash_file(web),
            thumbSha256=hash_file(thumb),width=outv['width'],height=outv['height'],duration=duration,
            videoCodec=outv['codec_name'],audioAction=('AAC intact' if audio and audio.get('codec_name')=='aac'
                else 'AAC encode' if audio else 'sin audio'),rights='pending',editorial='pending',
            publishable=False,artisticReview='required',stabilization='no aplicada; requiere revisión visual',
            denoise='no aplicado; requiere revisión visual',completedUtc=time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()))
        manifest['items'][sha]=entry;atomic_json(MANIFEST,manifest)
        with db:
            db.execute("UPDATE jobs SET status='done',meta=? WHERE sha=? AND profile=720",
                (json.dumps({'w':outv['width'],'h':outv['height'],'FileType':'MP4','codec':outv['codec_name'],
                             'duration':duration,'shape':w.orientation(outv['width'],outv['height'])}),sha))
            db.execute("INSERT INTO audit(event,sha,detail) VALUES('video-graded',?,?)",
                       (sha,json.dumps(dict(color=grade_description,duration=duration))))
    return True


def process_video(db):
    setup();manifest=load_manifest();rootfd=w.source();made=checked=blocked=0
    try:
        rows=db.execute("""SELECT f.name,f.sha,f.bytes FROM files f JOIN jobs j USING(sha)
            LEFT JOIN managed m USING(name,sha) WHERE f.present AND NOT f.duplicate
            AND lower(substr(f.name,length(f.name)-3))='.mp4'
            AND coalesce(m.state,'active') IN ('active','excluded') AND j.profile=720
            AND j.status IN ('queued','running') ORDER BY f.bytes""").fetchall()
        pending=len(rows)
        for row in rows[:1]:
            try:
                if process_video_one(db,row,manifest,rootfd):made+=1
                else:checked+=1
            except (OSError,ValueError,TypeError,KeyError,AttributeError,RuntimeError,subprocess.SubprocessError) as error:
                blocked+=1
                diagnostic('VIDEO',row['sha'],error)
                with db:
                    db.execute("UPDATE jobs SET status='error' WHERE sha=? AND profile=720",(row['sha'],))
                    db.execute("INSERT INTO audit(event,sha,detail) VALUES('video-review',?,?)",
                               (row['sha'],type(error).__name__))
                raise RuntimeError('Video editing stopped safely; see private per-SHA audit') from error
    finally:os.close(rootfd)
    return dict(summary=f'{made} vídeo corregido · {pending} por procesar al inicio · {blocked} bloqueados',
                more=pending>1)
