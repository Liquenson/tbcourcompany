"""Test the actual scheduler with isolated copies of its schema."""
from contextlib import closing
import sqlite3, tempfile, unittest
from pathlib import Path
import registry as r
from supervisor import complete, stable_resume_expired, suspension_expired


class Queue(unittest.TestCase):
    def test_sustained_safety_pause_is_bounded(self):
        self.assertFalse(suspension_expired(None,500))
        self.assertFalse(suspension_expired(100,279))
        self.assertTrue(suspension_expired(100,280))
        self.assertFalse(stable_resume_expired(None,500))
        self.assertFalse(stable_resume_expired(100,144))
        self.assertTrue(stable_resume_expired(100,145))

    def setUp(self):
        temp=tempfile.TemporaryDirectory(dir=r.BASE)
        self.addCleanup(temp.cleanup)
        self.file=Path(temp.name)/'queue.db'
        self.db=self.open()
        r.initialize(self.db)

    def open(self):
        db=sqlite3.connect(self.file)
        db.row_factory=sqlite3.Row
        self.addCleanup(db.close)
        return db

    def test_persistence_pressure_and_retry_limit(self):
        db=self.db
        with db:
            for i in [31,31,29]:
                r.enqueue(db,i,'test')
        self.assertEqual(db.execute('select count(*) from tasks').fetchone()[0],2)
        task=r.claim(db,'temperatura')
        self.assertEqual(task['agent'],29)
        self.assertIsNone(r.claim(db,'temperatura'))
        db.close()
        db=self.open()
        r.recover(db)
        self.assertEqual(db.execute('select state from tasks where agent=29').fetchone()[0],'queued')
        for attempt in (2,3):
            with db:
                db.execute('update tasks set ready=0')
            task=r.claim(db,'')
            self.assertEqual((task['agent'],task['attempts']),(29,attempt))
            complete(db,task,{},(1,0,0),'test')
        self.assertEqual(db.execute('select state from tasks where agent=29').fetchone()[0],'failed')
        self.assertEqual(r.claim(db,'')['agent'],31)

    def test_dag_and_change(self):
        db=self.db
        with db:
            r.enqueue(db,1,'test')
        first=r.claim(db,'')
        complete(db,first,{'summary':'scan','changed':True},(1,0,0))
        done={1}
        for _ in range(15):
            task=r.claim(db,'')
            i=task['agent']
            self.assertTrue(set(r.SPECS[i-1][2])<=done)
            complete(db,task,{'summary':'ok'},(1,0,0))
            done.add(i)
        self.assertEqual(done,set(range(1,17)))
        self.assertIsNone(r.claim(db,''))

    def test_paused(self):
        db=self.db
        with db:
            r.enqueue(db,2,'test')
            db.execute("update agents set mode='pausado' where id=1")
        self.assertIsNone(r.claim(db,''))
        self.assertIsNone(r.claim(db,''))
        with db:
            db.execute("update agents set mode='activo' where id=1")
        self.assertEqual(r.claim(db,'')['agent'],1)


if __name__=='__main__':
    unittest.main()
