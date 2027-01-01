"""Integration checks with a memory snapshot and private derived files."""
from contextlib import closing
import sqlite3, unittest
from credits import assign, identity, w


class Art(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(':memory:')
        with closing(sqlite3.connect(f'file:{w.BASE}/catalog.db?mode=ro',uri=True)) as db:
            db.backup(self.db)
        self.addCleanup(self.db.close)

    def test_batch(self):
        db=self.db
        ids=['a'*64,'b'*64]
        db.executemany('insert into files(name,sha,bytes,present,duplicate) values(?,?,?,?,0)',[
            ('watermark-test-one.webp',ids[0],10,1),('watermark-test-two.webp',ids[1],11,1)])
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
        active=self.db.execute('''select count(*) from watermarks w join files f using(sha)
            where f.present=1 and f.duplicate=0''').fetchone()[0]
        self.assertEqual(active,0)


if __name__=='__main__':
    unittest.main()
