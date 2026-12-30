import os, tempfile, unittest
from pathlib import Path
import worker as w


class Tests(unittest.TestCase):
    def test_orientation(self):
        for size, label in [((1,1),'cuadrado'),((2,1),'panorámico'),
                            ((3,2),'horizontal'),((2,3),'vertical')]:
            self.assertEqual(w.orientation(*size),label)

    def test_catalog(self):
        # Isolated copies of real input, never write to the configured library.
        original = w.BASE
        self.addCleanup(setattr,w,'BASE',original)
        root = Path(w.json.loads((original/'config.json').read_text())['source'])
        files = sorted(root.glob('*.[pP][nN][gG]'),key=lambda f:f.stat().st_size)
        self.assertGreaterEqual(len(files),2)
        with tempfile.TemporaryDirectory(dir=original) as folder:
            w.BASE = Path(folder)
            db = w.connect()
            fd = os.open(folder,os.O_DIRECTORY)
            self.addCleanup(os.close,fd)
            a,b = w.BASE/'a.png',w.BASE/'b.png'
            w.shutil.copyfile(files[0],a)
            w.shutil.copyfile(a,b)
            w.scan(db,fd,False)
            self.assertEqual(db.execute('select sum(duplicate) from files').fetchone()[0],2)
            db.execute("update jobs set status='running'")
            db.commit()
            b.rename(w.BASE/'removed')
            w.scan(db,fd,False)
            self.assertEqual(db.execute('select duplicate from files where present').fetchone()[0],1)
            w.shutil.copyfile(files[1],a)
            w.scan(db,fd,False)
            self.assertEqual(db.execute('select sum(present),sum(duplicate*present) from files').fetchone(),(1,0))
            self.assertEqual(db.execute("select count(*) from jobs where status='queued'").fetchone()[0],2)
            self.assertEqual(set(db.execute('select event from audit')),{('new',),('changed',),('removed',)})
            b.symlink_to(a)
            with self.assertRaises(OSError):
                w.scan(db,fd,False)
            with self.assertRaises(ValueError):
                w.opened(fd,'../config.json')
            db.close()


if __name__ == '__main__':
    unittest.main()
