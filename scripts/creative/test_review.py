import hashlib
import json
import os
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

import review


class CreativeReviewTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.root=Path(self.tmp.name)
        self.plug=self.root/'plug';self.plug.mkdir(mode=0o700)
        self.studio=self.root/'studio';(self.studio/'Reports').mkdir(parents=True,mode=0o700)
        (self.studio/'Edited').mkdir(mode=0o700)
        self.edit=self.studio/'Edited'/'candidate.webp';self.edit.write_bytes(b'private edited candidate');self.edit.chmod(0o600)
        self.sha='a'*64
        self.edit_hash=hashlib.sha256(self.edit.read_bytes()).hexdigest()
        manifest={'items':{self.sha:{'sourceSha256':self.sha,'editPath':str(self.edit),
                                     'editSha256':self.edit_hash}}}
        self.manifest=self.studio/'Reports'/'raw-edit-manifest.json'
        self.manifest.write_text(json.dumps(manifest));self.manifest.chmod(0o600)
        self.old_studio=review.STUDIO;self.old_manifest=review.MANIFEST;self.old_base=review.w.BASE
        review.STUDIO=self.studio;review.MANIFEST=self.manifest;review.w.BASE=self.plug
        db=review.w.connect()
        with db:
            db.execute("INSERT INTO files(name,sha,bytes,present,duplicate,visibility,rights,editorial) VALUES(?,?,?,?,?,?,?,?)",
                       ('candidate.ARW',self.sha,123,1,0,'private','pending','pending'))
        db.close()

    def tearDown(self):
        review.STUDIO=self.old_studio;review.MANIFEST=self.old_manifest;review.w.BASE=self.old_base
        self.tmp.cleanup()

    def test_approval_is_audited_but_never_grants_rights_or_visibility(self):
        result=review.review({'decision':'approved','items':[{'sha':self.sha,'variant':'natural','note':'Revisión de prueba'}]})
        self.assertTrue(result['ok']);self.assertFalse(result['rightsChanged']);self.assertFalse(result['published'])
        with closing(sqlite3.connect(self.plug/'catalog.db')) as db:
            self.assertEqual(db.execute('SELECT rights,editorial,visibility FROM files WHERE sha=?',(self.sha,)).fetchone(),
                             ('pending','approved','private'))
            self.assertEqual(db.execute('SELECT decision,variant,reviewer FROM creative_review_history WHERE sha=?',
                                        (self.sha,)).fetchone(),('approved','natural','operator'))

    def test_unavailable_signature_or_modified_candidate_is_refused(self):
        with self.assertRaises((ValueError,KeyError)):
            review.review({'decision':'approved','items':[{'sha':self.sha,'variant':'signature','note':''}]})
        self.edit.write_bytes(b'changed content')
        self.edit.chmod(0o600)
        with self.assertRaises(ValueError):
            review.review({'decision':'approved','items':[{'sha':self.sha,'variant':'natural','note':''}]})
        with closing(sqlite3.connect(self.plug/'catalog.db')) as db:
            self.assertEqual(db.execute('SELECT editorial FROM files WHERE sha=?',(self.sha,)).fetchone()[0],'pending')


if __name__=='__main__':unittest.main()
