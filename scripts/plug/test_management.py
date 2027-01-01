"""Management lifecycle tests use private copies in an isolated temporary root."""
import fcntl, hashlib, json, os, shutil, sqlite3, tempfile, unittest
from contextlib import ExitStack
from pathlib import Path
from PIL import Image
import worker as w
import management as m


class Management(unittest.TestCase):
    def setUp(self):
        self.repo=Path(__file__).resolve().parents[2]
        self.private=self.repo/'.tbc-media/management'
        self.private.mkdir(mode=0o700,parents=True,exist_ok=True)
        self.tmp=Path(tempfile.mkdtemp(prefix='test-',dir=self.private))
        self.addCleanup(shutil.rmtree,self.tmp,ignore_errors=True)
        self.source=self.tmp/'source'; self.trash=self.tmp/'trash'
        self.base=self.tmp/'plug'; self.agents=self.tmp/'agents'
        for folder in (self.source,self.trash,self.base,self.agents):
            folder.mkdir(mode=0o700)
        self.names=[]; self.hashes=[]
        for i in range(2):
            name=f'temporary-{i}.png'; target=self.source/name
            Image.new('RGB',(16+i,12),(30+i*20,70,90)).save(target)
            self.names.append(name); self.hashes.append(hashlib.sha256(target.read_bytes()).hexdigest())
        (self.base/'config.json').write_text(json.dumps({'source':str(self.source)}))
        os.chmod(self.base/'config.json',0o600)
        (self.agents/'dispatch.lock').touch(mode=0o600)
        queue=self.agents/'queue.db'
        q=sqlite3.connect(queue)
        try:
            q.executescript('CREATE TABLE agents(id INTEGER PRIMARY KEY,mode TEXT); CREATE TABLE tasks(agent INTEGER,reason TEXT,UNIQUE(agent,reason));')
            q.executemany("INSERT INTO agents VALUES(?,'activo')",[(i,) for i in range(2,29)])
        finally:
            q.close()
        os.chmod(queue,0o600)
        oldbase=w.BASE
        w.BASE=self.base
        self.addCleanup(setattr,w,'BASE',oldbase)
        self.db=w.connect()
        self.addCleanup(self.db.close)
        for name,sha in zip(self.names,self.hashes):
            size=(self.source/name).stat().st_size
            self.db.execute("INSERT INTO files(name,sha,bytes,present,duplicate) VALUES(?,?,?,1,0)",(name,sha,size))
            self.db.execute("INSERT INTO jobs VALUES(?,720,'done',?)",(sha,json.dumps({'shape':'horizontal'})))
            self.db.execute("INSERT INTO managed(name,sha,uid,bytes) VALUES(?,?,lower(hex(randomblob(16))),?)",(name,sha,size))
        self.db.commit()
        self.uids=[r[0] for r in self.db.execute('SELECT uid FROM managed ORDER BY name')]
        self.original_roots=m.roots
        def fixture_roots(stack):
            fds=[]
            for path in (self.source,self.trash):
                fd=os.open(path,os.O_DIRECTORY|os.O_NOFOLLOW); stack.callback(os.close,fd); fds.append(fd)
            return fds
        m.roots=fixture_roots
        self.addCleanup(setattr,m,'roots',self.original_roots)

    def call(self,action,ids=None,**extra):
        request={'action':action,'ids':ids or [self.uids[0]],'revision':self.db.execute('SELECT revision FROM management_control').fetchone()[0],**extra}
        return m.handle(request)

    def test_selectable_multi_and_lifecycle_with_scan_exclusions(self):
        self.assertTrue(self.call('exclude',self.uids)['ok'])
        self.assertEqual(self.db.execute('SELECT count(*) FROM files WHERE visibility="private"').fetchone()[0],2)
        self.assertEqual(self.db.execute('SELECT count(*) FROM files WHERE editorial="pending"').fetchone()[0],2)
        self.assertTrue(self.call('archive',[self.uids[0]])['ok'])
        fd=os.open(self.source,os.O_DIRECTORY)
        try: w.scan(self.db,fd,False)
        finally: os.close(fd)
        self.assertFalse(self.db.execute('SELECT present FROM files WHERE name=?',(self.names[0],)).fetchone()[0])
        self.assertTrue(self.call('restore',[self.uids[0]])['ok'])
        self.assertTrue((self.source/self.names[0]).is_file())
        self.assertTrue(self.call('trash',[self.uids[0]])['ok'])
        trash=self.trash/(self.uids[0]+'.media')
        self.assertTrue(trash.is_file())
        self.assertTrue(self.call('restore',[self.uids[0]])['ok'])
        self.assertTrue((self.source/self.names[0]).is_file())
        self.assertTrue(self.call('trash',[self.uids[0]])['ok'])
        prepared=self.call('prepare',[self.uids[0]])
        with self.assertRaises(m.Refused):
            self.call('delete',[self.uids[0]],challenge=prepared['challenge'],phrase='wrong')
        self.assertTrue(trash.is_file())
        result=self.call('delete',[self.uids[0]],challenge=prepared['challenge'],phrase=prepared['phrase'])
        self.assertTrue(result['ok'])
        self.assertFalse(trash.exists())
        self.assertEqual(self.db.execute('SELECT state FROM managed WHERE uid=?',(self.uids[0],)).fetchone()[0],'deleted')
        self.assertEqual(self.db.execute('SELECT count(*) FROM management_log WHERE action="delete" AND result="deleted"').fetchone()[0],1)

    def test_refuses_symlink_and_stale_revision(self):
        rev=self.db.execute('SELECT revision FROM management_control').fetchone()[0]
        os.symlink(self.source/self.names[1],self.source/'link.png')
        fd=os.open(self.source,os.O_DIRECTORY)
        try:
            with self.assertRaises(OSError): w.opened(fd,'link.png')
        finally: os.close(fd)
        with self.assertRaises(m.Refused):
            m.perform(self.db,{'action':'archive','ids':[self.uids[0]],'revision':rev-1})

    def test_refuses_parallel_supervisor_dispatch(self):
        path=self.agents/'dispatch.lock'
        with path.open('r+b') as held:
            fcntl.flock(held,fcntl.LOCK_EX|fcntl.LOCK_NB)
            with self.assertRaises(BlockingIOError):
                self.call('archive',[self.uids[0]])
            self.assertEqual(self.db.execute('SELECT state FROM managed WHERE uid=?',(self.uids[0],)).fetchone()[0],'active')

    def test_recovers_interrupted_atomic_move_from_intent(self):
        uid=self.uids[0]
        name=self.names[0]
        target=self.trash/(uid+'.media')
        os.rename(self.source/name,target)
        self.db.execute("INSERT INTO management_intent(uid,action,destination) VALUES(?,'trash','trash')",(uid,))
        self.db.commit()
        # Recovery advances the revision; the pre-recovery request is correctly stale.
        with self.assertRaises(m.Refused): self.call('archive',[self.uids[1]])
        self.assertEqual(self.db.execute('SELECT state FROM managed WHERE uid=?',(uid,)).fetchone()[0],'trash')
        self.assertTrue(self.call('archive',[self.uids[1]])['ok'])
        self.assertEqual(self.db.execute('SELECT count(*) FROM management_intent').fetchone()[0],0)
        self.assertEqual(hashlib.sha256(target.read_bytes()).hexdigest(),self.hashes[0])

    def test_nested_inventory_can_be_trashed_and_restored_safely(self):
        nested=self.source/'camera'/'day-1'
        nested.mkdir(parents=True,mode=0o700)
        image=nested/'frame.png'
        Image.new('RGB',(22,14),(80,40,120)).save(image)
        fd=os.open(self.source,os.O_DIRECTORY|os.O_NOFOLLOW)
        try:
            w.scan(self.db,fd,False)
        finally:
            os.close(fd)
        row=self.db.execute("SELECT uid,sha FROM managed WHERE name='camera/day-1/frame.png'").fetchone()
        self.assertIsNotNone(row)
        self.assertTrue(self.call('trash',[row[0]])['ok'])
        self.assertFalse(image.exists())
        trash=self.trash/(row[0]+'.media')
        self.assertTrue(trash.is_file())
        self.assertTrue(self.call('restore',[row[0]])['ok'])
        self.assertTrue(image.is_file())
        self.assertEqual(hashlib.sha256(image.read_bytes()).hexdigest(),row[1])


if __name__=='__main__': unittest.main()
