"""First private setup. Never display or replace an existing operator key."""
import json, os, secrets
from contextlib import closing
from registry import BASE, connect, initialize


def setup():
    os.umask(0o077)
    if BASE.resolve()!=BASE:
        raise PermissionError()
    BASE.mkdir(mode=0o700,parents=True,exist_ok=True)
    with closing(connect()) as db:
        initialize(db)
    path=BASE/'operator.json'
    if path.is_symlink():
        raise PermissionError()
    if not path.exists():
        with path.open('x') as out:
            json.dump(dict(user='operator',password=secrets.token_urlsafe(32),
                           csrf=secrets.token_hex(32)),out)


if __name__=='__main__':
    setup()
