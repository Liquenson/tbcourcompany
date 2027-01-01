import hashlib
import json
import os
from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest

import worker as w


class OwnerPolicyTest(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.root=Path(self.tmp.name)
        self.old_base=w.BASE
        w.BASE=self.root/'.tbc-media'/'plug'
        w.BASE.mkdir(parents=True,mode=0o700)
        self.source=self.root/'source';self.source.mkdir(mode=0o700)
        (w.BASE/'config.json').write_text(json.dumps({'source':str(self.source)}))
        os.chmod(w.BASE/'config.json',0o600)
        self.statement='Owner declaration fixture: own work, web publication only.'
        self.policy={'version':1,'declarationId':hashlib.sha256(self.statement.encode()).hexdigest(),
            'declaredAt':'2027-01-01T00:00:00Z','declarantUid':os.getuid(),'sourceRoot':str(self.source),
            'scope':'web-publication-of-owner-declared-material','permanentForFutureOwnerAddedFiles':True,
            'commercialLicensing':False,'externalEvidence':None,'statement':self.statement,
            'sourceSha256s':[],'items':[]}
        p=w.BASE/'owner-authorization.json';p.write_text(json.dumps(self.policy));os.chmod(p,0o600)
        self.db=w.connect()

    def tearDown(self):
        self.db.close();w.BASE=self.old_base;self.tmp.cleanup()

    def test_scanner_records_owner_added_sha_once_and_keeps_private(self):
        data=b'owner-declared photo fixture'
        (self.source/'test.png').write_bytes(data)
        fd=w.source()
        try:
            w.scan(self.db,fd,None)
            w.scan(self.db,fd,None)
        finally:
            os.close(fd)
        sha=hashlib.sha256(data).hexdigest()
        row=self.db.execute('select rights,editorial,visibility,duplicate from files where sha=?',(sha,)).fetchone()
        self.assertEqual(row,('approved','approved','private',0))
        policy=w.load_owner_policy()
        self.assertEqual(policy['sourceSha256s'],[sha])
        self.assertEqual(self.db.execute("select count(*) from audit where event='owner-declaration-applied' and sha=?",(sha,)).fetchone()[0],1)

    def test_unsafe_policy_permissions_fail_closed(self):
        os.chmod(w.BASE/'owner-authorization.json',0o644)
        with self.assertRaises(ValueError):
            w.load_owner_policy()

    def test_retired_test_sha_is_not_auto_approved_when_reintroduced(self):
        data=b'owner-declared photo fixture, now test material'
        sha=hashlib.sha256(data).hexdigest()
        self.policy['retiredSourceSha256s']=[sha]
        w.save_owner_policy(self.policy)
        (self.source/'test.png').write_bytes(data)
        fd=w.source()
        try:w.scan(self.db,fd,None)
        finally:os.close(fd)
        row=self.db.execute('select rights,editorial,visibility from files where sha=?',(sha,)).fetchone()
        self.assertEqual(row,('pending','pending','private'))
        self.assertEqual(w.load_owner_policy()['retiredSourceSha256s'],[sha])


if __name__=='__main__':
    unittest.main()
