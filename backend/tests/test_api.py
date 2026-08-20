"""API tests, each named for the leak it prevents.

The whole of this service's access control is "every query filters on owner".
These assert that, plus the two failure modes that would publish data by
accident: an unconfigured backend serving anyway, and one token writing
another's row.
"""
from __future__ import annotations

import importlib
import os

import pytest
from fastapi.testclient import TestClient

ALICE = "tok-alice"
BOB = "tok-bob"


def _client(tmp_path, tokens: str | None):
    os.environ["DB_PATH"] = str(tmp_path / "test.db")
    os.environ["AI_MODE"] = "off"
    if tokens is None:
        os.environ.pop("API_TOKENS", None)
    else:
        os.environ["API_TOKENS"] = tokens
    from app import limits, main

    importlib.reload(main)
    limits.reset()
    return TestClient(main.app)


def _bearer(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def secured(tmp_path):
    with _client(tmp_path, f"{ALICE},{BOB}") as c:
        yield c


@pytest.fixture
def unconfigured(tmp_path):
    with _client(tmp_path, None) as c:
        yield c


# --- authentication ---
def test_health_says_whether_storage_is_on_and_the_token_is_good(secured):
    body = secured.get("/api/health").json()
    assert body["storage_enabled"] is True
    assert body["auth_ok"] is False
    assert secured.get("/api/health", headers=_bearer(ALICE)).json()["auth_ok"] is True


def test_no_token_cannot_list_datasets(secured):
    assert secured.get("/api/datasets").status_code == 401


def test_wrong_token_cannot_list_datasets(secured):
    assert secured.get("/api/datasets", headers=_bearer("guess")).status_code == 401


def test_a_bare_token_without_the_bearer_scheme_is_refused(secured):
    assert secured.get("/api/datasets", headers={"Authorization": ALICE}).status_code == 401


# --- ownership ---
def test_a_token_sees_only_its_own_datasets(secured):
    secured.put("/api/datasets/d1", json={"name": "alice loan", "data": {"x": 1}}, headers=_bearer(ALICE))
    secured.put("/api/datasets/d2", json={"name": "bob loan", "data": {"x": 2}}, headers=_bearer(BOB))

    alice = secured.get("/api/datasets", headers=_bearer(ALICE)).json()
    assert [d["id"] for d in alice] == ["d1"]
    bob = secured.get("/api/datasets", headers=_bearer(BOB)).json()
    assert [d["id"] for d in bob] == ["d2"]


def test_guessing_another_owners_id_reads_nothing(secured):
    secured.put("/api/datasets/d1", json={"name": "alice", "data": {"x": 1}}, headers=_bearer(ALICE))
    r = secured.get("/api/datasets/d1", headers=_bearer(BOB))
    assert r.status_code == 404  # not 403 — a 403 would confirm it exists


def test_one_owner_cannot_overwrite_anothers_dataset(secured):
    secured.put("/api/datasets/d1", json={"name": "alice", "data": {"x": 1}}, headers=_bearer(ALICE))
    r = secured.put("/api/datasets/d1", json={"name": "bob", "data": {"x": 99}}, headers=_bearer(BOB))
    assert r.status_code == 409
    kept = secured.get("/api/datasets/d1", headers=_bearer(ALICE)).json()
    assert kept["data"] == {"x": 1}


def test_one_owner_cannot_delete_anothers_dataset(secured):
    secured.put("/api/datasets/d1", json={"name": "alice", "data": {"x": 1}}, headers=_bearer(ALICE))
    assert secured.delete("/api/datasets/d1", headers=_bearer(BOB)).status_code == 404
    assert secured.get("/api/datasets/d1", headers=_bearer(ALICE)).status_code == 200


def test_round_trip_survives_the_stored_json(secured):
    payload = {"loan": {"principal": 1000000}, "borrowers": [{"id": "b1"}]}
    secured.put("/api/datasets/d1", json={"name": "n", "data": payload}, headers=_bearer(ALICE))
    assert secured.get("/api/datasets/d1", headers=_bearer(ALICE)).json()["data"] == payload


# --- unconfigured backend: fails closed, never open ---
def test_an_unconfigured_backend_stores_nothing(unconfigured):
    """Forgetting API_TOKENS on a public host must not publish everyone's loans."""
    assert unconfigured.get("/api/health").json()["storage_enabled"] is False
    assert unconfigured.get("/api/datasets").status_code == 503
    assert unconfigured.put("/api/datasets/d1", json={"name": "n", "data": {}}).status_code == 503
    assert unconfigured.get("/api/findings").status_code == 503


def test_an_unconfigured_backend_is_not_unlocked_by_any_token(unconfigured):
    assert unconfigured.get("/api/datasets", headers=_bearer(ALICE)).status_code == 503


# --- uploads ---
def test_a_file_that_is_not_a_pdf_is_a_400_not_a_500(secured):
    r = secured.post(
        "/api/pdf/analyze",
        files={"file": ("x.pdf", b"%PDF-1.4 not really", "application/pdf")},
        headers=_bearer(ALICE),
    )
    assert r.status_code == 400
    assert "could not read that PDF" in r.json()["detail"]


def test_an_empty_upload_is_refused(secured):
    r = secured.post(
        "/api/pdf/analyze",
        files={"file": ("x.pdf", b"", "application/pdf")},
        headers=_bearer(ALICE),
    )
    assert r.status_code == 400


# --- rate limiting ---
def test_the_ai_endpoint_is_metered_per_owner(secured, monkeypatch):
    from app import limits

    monkeypatch.setenv("AI_RATE_LIMIT", "2")
    limits.reset()
    limits.check("alice")
    limits.check("alice")
    with pytest.raises(Exception) as e:
        limits.check("alice")
    assert getattr(e.value, "status_code", None) == 429
    limits.check("bob")  # a different owner has their own allowance


def test_the_window_rolls_forward(monkeypatch):
    from app import limits

    monkeypatch.setenv("AI_RATE_LIMIT", "1")
    monkeypatch.setenv("AI_RATE_WINDOW_SECONDS", "60")
    limits.reset()
    limits.check("alice", now=0.0)
    with pytest.raises(Exception):
        limits.check("alice", now=30.0)
    limits.check("alice", now=61.0)


# --- migration ---
def test_a_database_written_before_ownership_keeps_its_rows(tmp_path):
    import sqlite3

    path = tmp_path / "old.db"
    con = sqlite3.connect(path)
    con.executescript(
        """
        CREATE TABLE datasets (id TEXT PRIMARY KEY, name TEXT NOT NULL,
                               data TEXT NOT NULL, updated_at TEXT NOT NULL);
        CREATE TABLE findings (id TEXT PRIMARY KEY, file_name TEXT NOT NULL,
                               file_hash TEXT NOT NULL, result TEXT NOT NULL,
                               created_at TEXT NOT NULL);
        INSERT INTO datasets VALUES ('old', 'legacy', '{"x": 1}', '2026-01-01');
        """
    )
    con.commit()
    con.close()

    os.environ["DB_PATH"] = str(path)
    os.environ.pop("API_TOKENS", None)
    from app import db

    db.init_db()
    rows = db.list_datasets("local")
    assert [r["id"] for r in rows] == ["old"]
