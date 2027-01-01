import tempfile
import unittest
from pathlib import Path
import sqlite3
import stat

import categories as cms
from categories import _discover, classify_path, validate_categories


class DynamicCategoryTests(unittest.TestCase):
    def test_discovers_existing_folders_and_nested_subcategories(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / 'retratos' / 'estudio').mkdir(parents=True)
            (root / 'videos-verticales').mkdir()
            rows = _discover(root)
            self.assertEqual(len(rows), 3)
            tree = validate_categories(rows)
            nested = classify_path('retratos/estudio/file.arw', tree)
            self.assertEqual(nested['path'], ['retratos', 'retratos-estudio'])
            self.assertEqual(classify_path('videos-verticales/clip.mp4', tree)['mediaType'], 'video')

    def test_supports_many_categories_without_a_code_registry(self):
        rows = [{'id': f'categoria-{n}', 'label': f'Categoría {n}', 'folder': f'categoria-{n}',
                 'parentId': None, 'mediaType': 'mixed', 'enabled': True} for n in range(75)]
        self.assertEqual(len(validate_categories(rows)), 75)
        self.assertEqual(classify_path('categoria-74/archivo.png', rows)['id'], 'categoria-74')

    def test_rejects_traversal_or_wrong_parent_links(self):
        base = {'id': 'categoria', 'label': 'Categoría', 'parentId': None, 'mediaType': 'mixed', 'enabled': True}
        with self.assertRaises(ValueError):
            validate_categories([{**base, 'folder': '../fuera'}])
        parent = {**base, 'folder': 'raiz'}
        child = {'id': 'hija', 'label': 'Hija', 'folder': 'otra/hija', 'parentId': 'categoria',
                 'mediaType': 'photo', 'enabled': True}
        with self.assertRaises(ValueError):
            validate_categories([parent, child])

    def test_refuses_symbolic_directories(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            outside = root.parent / (root.name + '-outside')
            outside.mkdir()
            try:
                (root / 'external').symlink_to(outside, target_is_directory=True)
                with self.assertRaises(ValueError):
                    _discover(root)
            finally:
                outside.rmdir()

    def test_saves_private_configuration_with_backup_and_audit(self):
        with tempfile.TemporaryDirectory() as temp:
            base = Path(temp)
            old_plug, old_config = cms.PLUG, cms.CONFIG
            cms.PLUG = base / '.tbc-media' / 'plug'
            cms.CONFIG = cms.PLUG / 'categories.json'
            cms.PLUG.mkdir(parents=True, mode=0o700)
            root = base / 'source'; root.mkdir(mode=0o700)
            db_path = cms.PLUG / 'catalog.db'
            db = sqlite3.connect(db_path)
            db.execute('CREATE TABLE management_log(actor TEXT,action TEXT,previous TEXT,result TEXT)')
            db.commit(); db.close()
            first = [{'id':'photos','label':'Photos','folder':'photos','parentId':None,'mediaType':'photo','enabled':True}]
            second = first + [{'id':'photos-portraits','label':'Portraits','folder':'photos/portraits',
                               'parentId':'photos','mediaType':'photo','enabled':True}]
            try:
                cms.save_categories(first, root)
                cms.save_categories(second, root)
                self.assertEqual(len(cms.load_categories(root)), 2)
                self.assertTrue((root / 'photos' / 'portraits').is_dir())
                self.assertEqual(stat.S_IMODE(cms.CONFIG.stat().st_mode), 0o600)
                self.assertEqual(len(list(cms.PLUG.glob('backups/categories-before-*.json'))), 1)
                db = sqlite3.connect(db_path)
                self.assertEqual(db.execute("SELECT count(*) FROM management_log WHERE action='category-config'").fetchone()[0], 2)
                db.close()
            finally:
                cms.PLUG, cms.CONFIG = old_plug, old_config


if __name__ == '__main__':
    unittest.main()
