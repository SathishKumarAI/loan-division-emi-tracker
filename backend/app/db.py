"""SQLite persistence for loan datasets and AI PDF-analysis findings.

A single file DB on a Docker volume — zero-config and right-sized for a small
self-host. Datasets and findings are stored as JSON blobs so the schema tracks
the frontend's shapes without migrations.

Every row carries an `owner` (see `auth.py`: a hash of the caller's token) and
**every query filters on it**. That filter is the whole of the access control —
there is no row a caller can reach by guessing an id.
"""
from __future__ import annotations

import json
import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone


def _db_path() -> str:
    # Read per call, not at import, so tests and a restarted container can point
    # somewhere else without reloading the module.
    return os.environ.get("DB_PATH", "/data/loan.db")


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


@contextmanager
def _conn():
    path = _db_path()
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    con = sqlite3.connect(path)
    con.row_factory = sqlite3.Row
    try:
        yield con
        con.commit()
    finally:
        con.close()


def init_db() -> None:
    with _conn() as con:
        con.executescript(
            """
            CREATE TABLE IF NOT EXISTS datasets (
                id          TEXT PRIMARY KEY,
                name        TEXT NOT NULL,
                data        TEXT NOT NULL,
                updated_at  TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS findings (
                id          TEXT PRIMARY KEY,
                file_name   TEXT NOT NULL,
                file_hash   TEXT NOT NULL,
                result      TEXT NOT NULL,
                created_at  TEXT NOT NULL
            );
            """
        )
        # Databases written before ownership existed hold one person's rows;
        # 'local' is exactly who they belonged to, so the backfill is the
        # default value and no data moves.
        for table in ("datasets", "findings"):
            cols = {r["name"] for r in con.execute(f"PRAGMA table_info({table})")}
            if "owner" not in cols:
                con.execute(
                    f"ALTER TABLE {table} ADD COLUMN owner TEXT NOT NULL DEFAULT 'local'"
                )
        con.execute("CREATE INDEX IF NOT EXISTS idx_datasets_owner ON datasets(owner)")
        con.execute("CREATE INDEX IF NOT EXISTS idx_findings_owner ON findings(owner)")


# --- datasets ---
def list_datasets(owner: str) -> list[dict]:
    with _conn() as con:
        rows = con.execute(
            "SELECT id, name, updated_at FROM datasets WHERE owner = ? ORDER BY updated_at DESC",
            (owner,),
        ).fetchall()
        return [dict(r) for r in rows]


def get_dataset(ds_id: str, owner: str) -> dict | None:
    with _conn() as con:
        row = con.execute(
            "SELECT * FROM datasets WHERE id = ? AND owner = ?", (ds_id, owner)
        ).fetchone()
        if not row:
            return None
        return {"id": row["id"], "name": row["name"], "data": json.loads(row["data"]),
                "updated_at": row["updated_at"]}


def upsert_dataset(ds_id: str, name: str, data: dict, owner: str) -> dict | None:
    """Insert, or update only if this owner already holds that id.

    Returns None when the id belongs to someone else — a write must not be able
    to take over another owner's row, and must not reveal that it exists either.
    """
    ts = _now()
    with _conn() as con:
        existing = con.execute("SELECT owner FROM datasets WHERE id = ?", (ds_id,)).fetchone()
        if existing and existing["owner"] != owner:
            return None
        con.execute(
            """INSERT INTO datasets (id, name, data, updated_at, owner) VALUES (?, ?, ?, ?, ?)
               ON CONFLICT(id) DO UPDATE SET name=excluded.name, data=excluded.data,
               updated_at=excluded.updated_at""",
            (ds_id, name, json.dumps(data), ts, owner),
        )
    return {"id": ds_id, "name": name, "updated_at": ts}


def delete_dataset(ds_id: str, owner: str) -> bool:
    with _conn() as con:
        cur = con.execute("DELETE FROM datasets WHERE id = ? AND owner = ?", (ds_id, owner))
        return cur.rowcount > 0


# --- findings ---
def save_finding(fid: str, file_name: str, file_hash: str, result: dict, owner: str) -> None:
    with _conn() as con:
        con.execute(
            "INSERT INTO findings (id, file_name, file_hash, result, created_at, owner)"
            " VALUES (?,?,?,?,?,?)",
            (fid, file_name, file_hash, json.dumps(result), _now(), owner),
        )


def list_findings(owner: str) -> list[dict]:
    with _conn() as con:
        rows = con.execute(
            "SELECT id, file_name, file_hash, result, created_at FROM findings"
            " WHERE owner = ? ORDER BY created_at DESC LIMIT 100",
            (owner,),
        ).fetchall()
        return [
            {"id": r["id"], "file_name": r["file_name"], "file_hash": r["file_hash"],
             "result": json.loads(r["result"]), "created_at": r["created_at"]}
            for r in rows
        ]
