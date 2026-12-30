"""Integration checks with a memory snapshot and private derived files."""
from contextlib import closing
import io, json, sqlite3, subprocess, unittest
from PIL import Image, ImageChops, ImageStat
from credits import assign, identity, overlay, w


def frame(path):
    if path.suffix=='.webp':
        return Image.open(path).convert('RGB')
    data=subprocess.check_output(['ffmpeg','-v','error','-ss','2','-i',path,
                                  '-frames:v','1','-f','image2pipe','-vcodec','png','-'],timeout=30)
    return Image.open(io.BytesIO(data)).convert('RGB')


class Art(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(':memory:')
        with closing(sqlite3.connect(f'file:{w.BASE}/catalog.db?mode=ro',uri=True)) as db:
            db.backup(self.db)
        self.addCleanup(self.db.close)

    def test_batch(self):
        db=self.db
        ids=[r[0] for r in db.execute('select sha from watermarks limit 2')]
        self.assertEqual(len(ids),2)
        original=db.execute('select * from files').fetchall()
        data=identity(w.Path(__file__).with_name('identity.json'))
        assign(db,ids[:1],data)
        self.assertEqual(db.execute("select count(*) from credits where scope!='default' and scope=?",(ids[0],)).fetchone()[0],1)
        assign(db,ids,data)
        for sha in ids:
            self.assertIsNone(db.execute('select token from attribution where sha=?',(sha,)).fetchone()[0])
        with self.assertRaises(ValueError):
            assign(db,[ids[0],'0'*64],None)
        self.assertEqual(db.execute('select count(*) from credits where scope in (?,?)',ids).fetchone()[0],2)
        assign(db,ids,None)
        self.assertEqual(db.execute('select * from files').fetchall(),original)

    def test_marked(self):
        kinds=set()
        for sha,token,name,brand,handle in self.db.execute(
                'select sha,token,name,brand,instagram from attribution join files using(sha) where token is not null'):
            video=w.Path(name).suffix.lower() in w.VIDEO
            source=w.BASE/(sha+('.720.mp4' if video else '.photo.webp'))
            copy=w.BASE/(sha+'.'+token+'.marked'+('.mp4' if video else '.webp'))
            with copy.open('rb') as f:
                self.assertEqual(w.digest(f),token)
            if video:
                info=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',copy]))
                self.assertEqual([s['codec_name'] for s in info['streams']],['h264','aac'])
            a,b=frame(source),frame(copy)
            self.assertEqual(a.size,b.size)
            kinds.add((video,a.height>a.width))
            mask=overlay(*a.size,f'© {brand} · {handle}').getchannel('A')
            diff=ImageChops.difference(a,b).convert('L')
            marked=ImageStat.Stat(diff,mask).mean[0]
            outside=ImageStat.Stat(diff,mask.point(lambda x:0 if x else 255)).mean[0]
            self.assertGreater(marked,outside+8)
        self.assertEqual(len(kinds),4)


if __name__=='__main__':
    unittest.main()
