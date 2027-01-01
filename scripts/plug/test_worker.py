import os, tempfile, unittest
from pathlib import Path
from PIL import Image
from unittest.mock import patch
import worker as w


class Tests(unittest.TestCase):
    def test_orientation(self):
        for size, label in [((1,1),'cuadrado'),((2,1),'panorámico'),
                            ((3,2),'horizontal'),((2,3),'vertical')]:
            self.assertEqual(w.orientation(*size),label)

    def test_catalog(self):
        original = w.BASE
        self.addCleanup(setattr,w,'BASE',original)
        with tempfile.TemporaryDirectory(dir=original) as folder:
            w.BASE = Path(folder)
            db = w.connect()
            source=Path(folder)/'source'; source.mkdir()
            nested=source/'nested'; nested.mkdir()
            a,b=nested/'a.png',nested/'b.png'
            Image.new('RGB',(16,12),(30,70,90)).save(a)
            w.shutil.copyfile(a,b)
            ds=source/'.DS_Store'; ds.write_bytes(b'ignored metadata')
            apple=source/'._capture.arw'; apple.write_bytes(b'AppleDouble')
            disguised=source/'capture.ARW'; disguised.write_bytes(b'\x00\x05\x16\x07'+b'auxiliary')
            fd = os.open(source,os.O_DIRECTORY)
            self.addCleanup(os.close,fd)
            w.scan(db,fd,False)
            self.assertEqual(db.execute('select sum(duplicate) from files').fetchone()[0],2)
            self.assertEqual(set(db.execute('select name from files')),
                             {('nested/a.png',),('nested/b.png',)})
            db.execute("update jobs set status='running'")
            db.commit()
            b.unlink()
            w.scan(db,fd,False)
            self.assertEqual(db.execute('select duplicate from files where present').fetchone()[0],1)
            Image.new('RGB',(18,12),(120,80,40)).save(a)
            w.scan(db,fd,False)
            self.assertEqual(db.execute('select sum(present),sum(duplicate*present) from files').fetchone(),(1,0))
            self.assertEqual(db.execute("select count(*) from jobs where status='queued'").fetchone()[0],2)
            self.assertEqual(set(db.execute('select event from audit')),{('new',),('changed',),('removed',)})
            (nested/'link.png').symlink_to(a)
            # Media symlinks are skipped and never enter the inventory.
            w.scan(db,fd,False)
            self.assertFalse(db.execute("select 1 from files where name='nested/link.png'").fetchone())
            with self.assertRaises(ValueError):
                w.opened(fd,'../config.json')
            with self.assertRaises(ValueError):
                w.opened(fd,'nested/../config.json')
            db.close()

    def test_scanner_reuses_sha_when_secure_stat_fingerprint_is_unchanged(self):
        original=w.BASE
        self.addCleanup(setattr,w,'BASE',original)
        with tempfile.TemporaryDirectory(dir=original) as folder:
            w.BASE=Path(folder);source=Path(folder)/'source';source.mkdir()
            Image.new('RGB',(90,60),(20,80,140)).save(source/'new.png')
            db=w.connect();fd=os.open(source,os.O_DIRECTORY|os.O_NOFOLLOW)
            self.addCleanup(os.close,fd);self.addCleanup(db.close)
            with patch.object(w,'digest',wraps=w.digest) as digest:
                w.scan(db,fd,False);first=digest.call_count
                w.scan(db,fd,False)
                self.assertEqual(first,1)
                self.assertEqual(digest.call_count,first)


if __name__ == '__main__':
    unittest.main()
