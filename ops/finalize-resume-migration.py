#!/usr/bin/env python3
"""One-time cleanup after the new resume page and snapshot have been verified."""
import argparse
import base64
import json
import os
from pathlib import Path
import shutil
import sqlite3
import time

parser = argparse.ArgumentParser()
parser.add_argument("db_dir", type=Path)
parser.add_argument("--yes", action="store_true")
args = parser.parse_args()
if not args.yes:
    parser.error("After confirming the new site is healthy, pass --yes.")
directory = args.db_dir.resolve()
database = directory / "db.sqlite3"
env = directory / ".env"
if not database.is_file() or not env.is_file() or env.is_symlink() or database.is_symlink():
    raise SystemExit("Missing private database or configuration")
os.umask(0o077)
db = sqlite3.connect(database, timeout=15)
db.row_factory = sqlite3.Row
db.execute("PRAGMA busy_timeout=15000")
if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='resume_content'").fetchone():
    print("No legacy resume table; nothing to clean.")
    raise SystemExit(0)

# Preserve the original record and all database data before removing the obsolete table.
backup_dir = directory / "migration-backups" / (time.strftime("%Y%m%d-%H%M%S") + "-" + str(os.getpid()))
backup_dir.mkdir(mode=0o700, parents=True)
with sqlite3.connect(backup_dir / "db.sqlite3") as backup:
    db.backup(backup)
    if backup.execute("PRAGMA quick_check").fetchone()[0] != "ok":
        raise SystemExit("Backup integrity check failed; legacy table retained")
shutil.copyfile(env, backup_dir / ".env")
(backup_dir / "db.sqlite3").chmod(0o600)
(backup_dir / ".env").chmod(0o600)

try:
    db.execute("BEGIN IMMEDIATE")
    row = db.execute("SELECT * FROM resume_profile WHERE id=1").fetchone()
    values = [line.split("=", 1)[1].strip().strip('"').strip("'") for line in env.read_text().splitlines() if line.startswith("RESUME_DATA_B64=")]
    if row is None or len(values) != 1:
        raise ValueError("missing normalized profile or snapshot")
    snap = json.loads(base64.b64decode(values[0], validate=True))
    if snap["revision"] != row["revision"]:
        raise ValueError("snapshot revision does not match DB")
    for key, value in snap["content"]["profile"].items():
        if row[key] != value:
            raise ValueError("snapshot profile mismatch")
    for category in ("education", "work", "projects", "skills", "engineering"):
        items = db.execute("SELECT * FROM resume_entries WHERE category=? ORDER BY position", (category,)).fetchall()
        if len(items) != len(snap["content"][category]):
            raise ValueError("snapshot category count mismatch")
        for stored, item in zip(items, snap["content"][category]):
            if any(stored[key] != value for key, value in item.items()):
                raise ValueError("snapshot entry mismatch")
    db.execute("PRAGMA secure_delete=ON")
    db.execute("DROP TABLE resume_content")
    db.commit()
    print("Legacy resume table removed; verified normalized DB, private snapshot and SQLite backup.")
except Exception:
    db.rollback()
    raise SystemExit("Verification failed; legacy resume retained. Check schema/snapshot before retrying.")
finally:
    db.close()
