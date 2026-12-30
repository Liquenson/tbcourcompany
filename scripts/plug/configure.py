"""One-time local setup. No secrets in command-line arguments."""
import json, os, re, secrets
from pathlib import Path

os.umask(0o077)
base=Path.cwd()/'.tbc-media/plug'
if base.resolve()!=base:
    raise ValueError('unsafe destination')
base.mkdir(parents=True,exist_ok=True)
if base.stat().st_mode & 0o077:
    raise ValueError('private directory required')
source=Path(input('Carpeta local absoluta: ')).expanduser()
host=input('Hostname privado de Serve sin protocolo: ').strip()
if (not source.is_dir() or source.resolve()!=source or source.is_relative_to(Path.cwd())
        or base.is_relative_to(source) or not re.fullmatch(r'[-a-z0-9.]+\.ts\.net',host)):
    raise ValueError('invalid configuration')
with (base/'config.json').open('x') as out:
    json.dump(dict(source=str(source),host=host,external=[],password=secrets.token_urlsafe(24)),out)
