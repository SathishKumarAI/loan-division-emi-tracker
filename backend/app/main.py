"""FastAPI backend: server-side dataset storage + Claude PDF analysis.

Additive to the local-first SPA — the calculator works without this service;
the backend adds cross-device storage and AI-assisted PDF validation. All AI
output is returned for human confirmation before it drives any calculation.
"""
from __future__ import annotations

import hashlib
import os
import tempfile
import uuid

from fastapi import Depends, FastAPI, File, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from . import db, limits
from .ai import AI_MODE, analyze_pdf
from .auth import auth_required, current_owner, resolve_owner, warn_if_unconfigured
from .pdf import extract_text, page_count, render_images

app = FastAPI(title="Loan Division Tracker API", version="1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get(
        "CORS_ORIGINS", "http://localhost:8090,http://localhost:5173"
    ).split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def _startup() -> None:
    db.init_db()
    warn_if_unconfigured()


@app.get("/api/health")
def health(authorization: str | None = Header(default=None)) -> dict:
    """Unauthenticated on purpose — the client uses it to discover whether a
    token is needed, and (if it sent one) whether that token is good."""
    return {
        "status": "ok",
        "ai_mode": AI_MODE,
        # Storage is off until tokens exist, so "needs a token" is always true
        # from the client's point of view; `storage_enabled` says which it is.
        "auth_required": True,
        "storage_enabled": auth_required(),
        "auth_ok": resolve_owner(authorization) is not None,
    }


# --- datasets (server-side storage) ---
class DatasetIn(BaseModel):
    name: str
    data: dict


@app.get("/api/datasets")
def datasets(owner: str = Depends(current_owner)) -> list[dict]:
    return db.list_datasets(owner)


@app.get("/api/datasets/{ds_id}")
def get_dataset(ds_id: str, owner: str = Depends(current_owner)) -> dict:
    ds = db.get_dataset(ds_id, owner)
    if not ds:
        # Someone else's id and a nonexistent id answer identically — a 403 here
        # would confirm the row exists.
        raise HTTPException(404, "dataset not found")
    return ds


@app.put("/api/datasets/{ds_id}")
def put_dataset(ds_id: str, body: DatasetIn, owner: str = Depends(current_owner)) -> dict:
    saved = db.upsert_dataset(ds_id, body.name, body.data, owner)
    if saved is None:
        raise HTTPException(409, "that dataset id is already taken")
    return saved


@app.delete("/api/datasets/{ds_id}")
def remove_dataset(ds_id: str, owner: str = Depends(current_owner)) -> dict:
    if not db.delete_dataset(ds_id, owner):
        raise HTTPException(404, "dataset not found")
    return {"deleted": ds_id}


# --- AI PDF analysis ---
@app.post("/api/pdf/analyze")
async def pdf_analyze(
    file: UploadFile = File(...),
    owner: str = Depends(current_owner),
) -> dict:
    # Every call is a Claude request over the text and one image per page —
    # metered before a byte is read.
    limits.check(owner)
    raw = await file.read()
    if not raw:
        raise HTTPException(400, "empty file")
    if len(raw) > 20 * 1024 * 1024:
        raise HTTPException(413, "PDF too large (max 20 MB)")
    file_hash = hashlib.sha256(raw).hexdigest()[:16]

    with tempfile.TemporaryDirectory() as workdir:
        # A file that is not a readable PDF is the caller's problem, not a
        # server fault: unwrapped, PyMuPDF's exception escaped as a 500 with a
        # stack trace, and the UI showed "Backend returned 500".
        try:
            text = extract_text(raw)
            images = render_images(raw, workdir)
        except Exception as e:
            raise HTTPException(400, f"could not read that PDF: {e}")
        try:
            result = analyze_pdf(text, images, workdir)
        except Exception as e:  # surface a clean error to the UI
            raise HTTPException(502, f"AI analysis failed: {e}")

    fid = uuid.uuid4().hex[:12]
    finding = {
        "file_name": file.filename,
        "file_hash": file_hash,
        "pages": page_count(raw),
        "ai_mode": AI_MODE,
        **result,
    }
    db.save_finding(fid, file.filename or "upload.pdf", file_hash, finding, owner)
    return {"finding_id": fid, **finding}


@app.get("/api/findings")
def findings(owner: str = Depends(current_owner)) -> list[dict]:
    return db.list_findings(owner)
