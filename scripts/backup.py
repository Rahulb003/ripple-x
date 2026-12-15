"""Make a consistent SQLite backup without overwriting an existing file."""
import argparse,sqlite3,os
from pathlib import Path
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('database',type=Path);p.add_argument('destination',type=Path);a=p.parse_args()
    with sqlite3.connect(a.database.resolve().as_uri()+'?mode=ro',uri=True) as source:
        fd=os.open(a.destination,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600);os.close(fd)
        try:
            with sqlite3.connect(a.destination) as dest:
                source.backup(dest)
                if dest.execute('PRAGMA integrity_check').fetchone()!=('ok',):raise RuntimeError('Integrity check failed.')
        except Exception:
            a.destination.unlink();raise
