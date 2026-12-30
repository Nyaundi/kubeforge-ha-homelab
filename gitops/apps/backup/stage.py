"""Copy an app's volume to a staging folder. SQLite files go through SQLite's backup API, because
copying one while the app is writing to it can give a corrupt file. Usage: stage.py SRC DST ..."""
import os
import pathlib
import shutil
import sqlite3
import sys

SKIP_DIRS = {"lost+found", "log", "cache", "transcodes"}


def is_sqlite(path):
    with open(path, "rb") as f:
        return f.read(16) == b"SQLite format 3\0"


def open_readonly(path):
    db = sqlite3.connect(f"{path.as_uri()}?mode=ro", uri=True, timeout=60)
    try:
        db.execute("select count(*) from sqlite_master").fetchone()
        return db
    except sqlite3.OperationalError:
        db.close()
        # In WAL mode, a database nobody has open has no side files, and SQLite cannot create them on a
        # read-only mount. With no -wal file the main file is complete, so read it as a plain file.
        if pathlib.Path(f"{path}-wal").exists():
            raise
        return sqlite3.connect(f"{path.as_uri()}?immutable=1", uri=True)


def stage(src, dst):
    for root, dirs, files in os.walk(src, onerror=fail):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        out = pathlib.Path(dst, os.path.relpath(root, src))
        out.mkdir(parents=True, exist_ok=True)
        for name in files:
            path = pathlib.Path(root, name)
            # Left out: SQLite's own side files (the backup API merges them), sockets and links.
            if name.endswith(("-wal", "-shm", "-journal")) or path.is_symlink() or not path.is_file():
                continue
            if is_sqlite(path):
                source = open_readonly(path)
                copy = sqlite3.connect(out / name)
                source.backup(copy)
                result = copy.execute("PRAGMA integrity_check").fetchone()[0]
                copy.close()
                source.close()
                if result != "ok":
                    sys.exit(f"{path}: integrity check failed: {result}")
                print(f"sqlite {path}: ok")
            else:
                shutil.copy2(path, out / name)


def fail(error):
    raise error


if __name__ == "__main__":
    pairs = sys.argv[1:]
    for src, dst in zip(pairs[::2], pairs[1::2], strict=True):
        stage(src, dst)
