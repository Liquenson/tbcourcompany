"""Private, configuration-driven category tree for DAM and Creative Studio."""
import json
import os
import re
import stat
import sqlite3
import sys
import time
import unicodedata
from pathlib import Path, PurePosixPath

PROJECT = Path.cwd()
PLUG = PROJECT / '.tbc-media' / 'plug'
CONFIG = PLUG / 'categories.json'


def _private_json(path, limit=2 * 1024 * 1024):
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or stat.S_ISLNK(info.st_mode) or info.st_nlink != 1 or info.st_mode & 0o077:
        raise PermissionError('private category state')
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    try:
        current = os.fstat(fd)
        if (current.st_ino, current.st_dev, current.st_size) != (info.st_ino, info.st_dev, info.st_size):
            raise PermissionError('category state changed')
        raw = os.read(fd, limit + 1)
        if len(raw) > limit:
            raise ValueError('category config too large')
        return json.loads(raw)
    finally:
        os.close(fd)


def source_root():
    config = _private_json(PLUG / 'config.json')
    source = config.get('source')
    if not isinstance(source, str) or not os.path.isabs(source):
        raise ValueError('invalid configured source')
    root = Path(source)
    if root.is_symlink() or root.resolve(strict=True) != root or not root.is_dir():
        raise ValueError('unsafe configured source')
    return root


def _slug(value):
    ascii_name = unicodedata.normalize('NFKD', value).encode('ascii', 'ignore').decode().lower()
    result = re.sub(r'[^a-z0-9]+', '-', ascii_name).strip('-')
    if not result:
        raise ValueError('category needs a stable identifier')
    return result


def validate_categories(categories):
    if not isinstance(categories, list):
        raise ValueError('categories must be an array')
    ids, folders, by_id = set(), set(), {}
    clean = []
    required = {'id', 'label', 'folder', 'parentId', 'mediaType', 'enabled'}
    for row in categories:
        if not isinstance(row, dict) or set(row) != required:
            raise ValueError('invalid category fields')
        ident, label, folder = row['id'], row['label'], row['folder']
        if (not isinstance(ident, str) or not re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*', ident)
                or ident in ids):
            raise ValueError('invalid or duplicate category id')
        if (not isinstance(label, str) or not 1 <= len(label) <= 100 or
                unicodedata.normalize('NFC', label) != label or
                any(unicodedata.category(char).startswith('C') for char in label)):
            raise ValueError('invalid category label')
        if (not isinstance(folder, str) or not folder or '\\' in folder or folder.startswith('/')
                or str(PurePosixPath(folder)) != folder or any(part in ('', '.', '..') for part in folder.split('/'))
                or any(part.startswith('.') for part in folder.split('/')) or folder in folders):
            raise ValueError('invalid or duplicate category folder')
        parent = row['parentId']
        if parent is not None:
            if not isinstance(parent, str) or parent not in by_id:
                raise ValueError('category parent must precede its child')
            expected_parent = by_id[parent]['folder']
            if PurePosixPath(folder).parent.as_posix() != expected_parent:
                raise ValueError('category folder must be a direct child of its parent')
        elif '/' in folder:
            raise ValueError('top-level category cannot have a nested folder')
        if row['mediaType'] not in ('photo', 'video', 'mixed') or not isinstance(row['enabled'], bool):
            raise ValueError('invalid category media type or enabled state')
        item = {'id': ident, 'label': label, 'folder': folder, 'parentId': parent,
                'mediaType': row['mediaType'], 'enabled': row['enabled']}
        clean.append(item)
        ids.add(ident); folders.add(folder); by_id[ident] = item
    return clean


def _discover(root):
    categories, id_by_folder = [], {}

    def walk(directory, relative='', parent=None, top_kind='mixed'):
        for entry in sorted(os.scandir(directory), key=lambda item: item.name.casefold()):
            if entry.is_symlink():
                raise ValueError('symbolic link in media category tree')
            if not entry.is_dir(follow_symlinks=False):
                continue
            path = f'{relative}/{entry.name}' if relative else entry.name
            if not relative:
                lowered = entry.name.casefold()
                top_kind = 'video' if lowered.startswith('video') else 'photo' if lowered.startswith(('foto', 'fotografia')) else 'mixed'
            ident = _slug(path)
            if any(row['id'] == ident for row in categories):
                ident = f'{ident}-{len(categories) + 1}'
            label = ' '.join(word[:1].upper() + word[1:] for word in entry.name.replace('_', ' ').replace('-', ' ').split())
            categories.append({'id': ident, 'label': label, 'folder': path, 'parentId': parent,
                               'mediaType': top_kind, 'enabled': True})
            id_by_folder[path] = ident
            walk(entry.path, path, ident, top_kind)

    walk(root)
    return categories


def _ensure_folders(root, categories):
    root_fd = os.open(root, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        for row in sorted(categories, key=lambda item: (item['folder'].count('/'), item['folder'])):
            current = os.dup(root_fd)
            try:
                for part in row['folder'].split('/'):
                    try:
                        child = os.open(part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=current)
                    except FileNotFoundError:
                        os.mkdir(part, mode=0o700, dir_fd=current)
                        child = os.open(part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=current)
                    os.close(current); current = child
            finally:
                os.close(current)
    finally:
        os.close(root_fd)


def _save(categories, root, backup=True):
    categories = validate_categories(categories)
    PLUG.mkdir(mode=0o700, parents=True, exist_ok=True)
    if PLUG.is_symlink() or PLUG.resolve(strict=True) != PLUG or PLUG.stat().st_mode & 0o077:
        raise PermissionError('unsafe private category directory')
    _ensure_folders(root, categories)
    previous_count = 0
    if CONFIG.exists():
        old = _private_json(CONFIG)
        previous_count = len(old.get('categories', []))
        if backup:
            backup_dir = PLUG / 'backups'
            backup_dir.mkdir(mode=0o700, exist_ok=True)
            os.chmod(backup_dir, 0o700)
            backup = backup_dir / f'categories-before-{time.time_ns()}.json'
            fd = os.open(backup, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
            with os.fdopen(fd, 'w', encoding='utf-8') as stream:
                json.dump(old, stream, ensure_ascii=False, indent=2); stream.write('\n')
                stream.flush(); os.fsync(stream.fileno())
    temporary = PLUG / f'.categories.{os.getpid()}.tmp'
    fd = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, 'w', encoding='utf-8') as stream:
        json.dump({'schema': 1, 'categories': categories}, stream, ensure_ascii=False, indent=2)
        stream.write('\n'); stream.flush(); os.fsync(stream.fileno())
    os.replace(temporary, CONFIG); os.chmod(CONFIG, 0o600)
    catalog_db = PLUG / 'catalog.db'
    if catalog_db.exists() and not catalog_db.is_symlink():
        db = sqlite3.connect(catalog_db, timeout=4)
        try:
            db.execute("INSERT INTO management_log(actor,action,previous,result) VALUES('operator','category-config',?,?)",
                       (f'{previous_count} categories', f'{len(categories)} categories saved'))
            db.commit()
        finally:
            db.close()
    return categories


def load_categories(root=None):
    root = root or source_root()
    if CONFIG.exists():
        data = _private_json(CONFIG)
        if data.get('schema') != 1:
            raise ValueError('unsupported category schema')
        return validate_categories(data.get('categories'))
    return _save(_discover(root), root, backup=False)


def save_categories(categories, root=None):
    return _save(categories, root or source_root())


def classify_path(relative, categories):
    if not isinstance(relative, str) or '\\' in relative or relative.startswith('/'):
        return None
    path = PurePosixPath(relative)
    if any(part in ('', '.', '..') for part in path.parts):
        return None
    matches = [row for row in categories if row['enabled'] and
               (relative == row['folder'] or relative.startswith(row['folder'] + '/'))]
    if not matches:
        return None
    row = max(matches, key=lambda item: len(item['folder']))
    chain, current = [], row
    while current:
        chain.append(current['id'])
        current = next((candidate for candidate in categories if candidate['id'] == current['parentId']), None)
    return {'id': row['id'], 'path': list(reversed(chain)), 'mediaType': row['mediaType']}


if __name__ == '__main__':
    action = sys.argv[1] if len(sys.argv) > 1 else ''
    if action == 'read':
        print(json.dumps({'schema': 1, 'categories': load_categories()}, ensure_ascii=False))
    elif action == 'save':
        value = json.load(sys.stdin)
        result = save_categories(value.get('categories'))
        print(json.dumps({'saved': len(result)}))
    else:
        raise SystemExit(2)
