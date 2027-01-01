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

    def test_explicit_reinstatement_is_limited_to_exact_retired_sha(self):
        approved=b'owner selected cover';still_retired=b'other retired test fixture'
        approved_sha=hashlib.sha256(approved).hexdigest()
        blocked_sha=hashlib.sha256(still_retired).hexdigest()
        statement='The owner selected this exact cover for website publication.'
        self.policy['retiredSourceSha256s']=sorted([approved_sha,blocked_sha])
        self.policy['reinstatement']={'sourceSha256s':[approved_sha],
            'statement':statement,'declarationId':hashlib.sha256(statement.encode()).hexdigest(),
            'channel':'web','commercialLicensing':False,'externalEvidence':None}
        w.save_owner_policy(self.policy)
        self.assertEqual(w.owner_authorized_hashes(w.load_owner_policy()),{approved_sha})
        (self.source/'approved.png').write_bytes(approved)
        (self.source/'blocked.png').write_bytes(still_retired)
        # A previous test cancellation is reopened only for the reauthorized hash.
        with self.db:
            self.db.execute("insert into jobs values(?,720,'cancelled-test','old test metadata')",(approved_sha,))
            self.db.execute("insert into jobs values(?,720,'cancelled-test','old test metadata')",(blocked_sha,))
        (w.BASE/(approved_sha+'.photo.webp')).write_bytes(b'old derivative')
        (w.BASE/(approved_sha+'.thumb.webp')).write_bytes(b'old thumbnail')
        (w.BASE/(blocked_sha+'.photo.webp')).write_bytes(b'old derivative')
        (w.BASE/(blocked_sha+'.thumb.webp')).write_bytes(b'old thumbnail')
        fd=w.source()
        try:w.scan(self.db,fd,None)
        finally:os.close(fd)
        rows={sha:(rights,editorial,visibility) for sha,rights,editorial,visibility in
            self.db.execute('select sha,rights,editorial,visibility from files')}
        self.assertEqual(rows[approved_sha],('approved','approved','private'))
        self.assertEqual(rows[blocked_sha],('pending','pending','private'))
        jobs=dict(self.db.execute('select sha,status from jobs'))
        self.assertEqual(jobs[approved_sha],'queued')
        self.assertEqual(jobs[blocked_sha],'cancelled-test')

    def test_reinstatement_cannot_name_non_retired_hash(self):
        sha=hashlib.sha256(b'fixture').hexdigest()
        statement='Specific web approval.'
        self.policy['reinstatement']={'sourceSha256s':[sha],'statement':statement,
            'declarationId':hashlib.sha256(statement.encode()).hexdigest(),
            'channel':'web','commercialLicensing':False,'externalEvidence':None}
        w.save_owner_policy(self.policy)
        with self.assertRaises(ValueError):w.load_owner_policy()


if __name__=='__main__':
    unittest.main()
