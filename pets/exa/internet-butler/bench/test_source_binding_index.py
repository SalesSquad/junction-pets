import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from source_binding_index import SourceBindingIndex

class IndexTests(unittest.TestCase):
    def setUp(self):
        t=tempfile.TemporaryDirectory();self.addCleanup(t.cleanup)
        self.path=Path(t.name)/'source.json'
        self.record={'repo':'Owner/Repo','commit':'a'*40,'tree':'b'*40,'entries':[{'path':'Cargo.toml','blob':'c'*40,'mode':33188}]}
        self.data={'schema':'butler.git-root-provenance/v1','records':[self.record]}
    def index(self):
        raw=json.dumps(self.data).encode();self.path.write_bytes(raw)
        return SourceBindingIndex(self.path,hashlib.sha256(raw).hexdigest())
    def test_exact(self):
        r=self.index().lookup('owner/repo','a'*40,'Cargo.toml')
        self.assertEqual(r['blob'],'c'*40);self.assertEqual(r['status'],'observed');self.assertFalse(r['execution_verified'])
    def test_unknown_not_absent(self):
        i=self.index()
        for repo,sha,path in [('owner/other','a'*40,'Cargo.toml'),('owner/repo','d'*40,'Cargo.toml'),('owner/repo','a'*40,'cargo.toml')]:
            r=i.lookup(repo,sha,path);self.assertEqual(r['status'],'not_observed');self.assertNotIn('blob',r)
    def test_changed_bytes(self):
        i=self.index();self.path.write_bytes(self.path.read_bytes()+b' ')
        with self.assertRaises(ValueError):SourceBindingIndex(self.path,i.snapshot_sha256)
    def test_ambiguous_revision_and_path(self):
        self.data['records'].append(dict(self.record))
        with self.assertRaises(ValueError):self.index()
        self.data['records'].pop();self.record['entries'].append(dict(self.record['entries'][0]))
        with self.assertRaises(ValueError):self.index()
    def test_malformed_inputs(self):
        i=self.index()
        for path in ('../Cargo.toml','sub/file','..',''):
            with self.assertRaises(ValueError):i.lookup('owner/repo','a'*40,path)
        self.record['entries'][0]['mode']=40960
        with self.assertRaises(ValueError):self.index()
