"""Bearer-token authentication and per-token data ownership.

Deliberately not a user system: no signup, no passwords, no sessions. The
operator sets ``API_TOKENS`` to a comma-separated list of secrets and hands one
to each person. A token *is* an identity — the owner key written against a row
is a hash of it, so the secret itself never reaches the database and a stolen
database cannot be replayed against the API.

**No tokens configured means storage is off, not open.** Every data route then
answers 503. The alternative — serving openly when unconfigured — turns one
forgotten environment variable into a public dump of everyone's loans, and the
peer address cannot be used to soften that: behind Docker's port forward or any
reverse proxy, every request already looks like it came from the local network.

ponytail: shared secrets, one per person, revoked by editing the environment.
Move to OIDC when there are users who cannot be handed a secret out of band.
"""
from __future__ import annotations

import hashlib
import logging
import os
import secrets

from fastapi import Header, HTTPException

log = logging.getLogger("uvicorn.error")


def _tokens() -> set[str]:
    """Read at call time so tests (and a container restart) can change it."""
    raw = os.environ.get("API_TOKENS", "")
    return {t.strip() for t in raw.split(",") if t.strip()}


def auth_required() -> bool:
    return bool(_tokens())


def owner_of(token: str) -> str:
    """Stable, non-reversible identity for a token."""
    return hashlib.sha256(token.encode()).hexdigest()[:32]


# The owner rows carried before ownership existed — kept so a pre-auth database
# is readable again by whoever is given the first token (see docs/DEPLOY.md).
LEGACY_OWNER = "local"


def _bearer(header: str | None) -> str | None:
    if not header:
        return None
    scheme, _, value = header.partition(" ")
    if scheme.lower() != "bearer" or not value.strip():
        return None
    return value.strip()


def resolve_owner(header: str | None) -> str | None:
    """Owner for a valid token, else None. Compared in constant time."""
    token = _bearer(header)
    if not token:
        return None
    for known in _tokens():
        if secrets.compare_digest(token, known):
            return owner_of(known)
    return None


def current_owner(authorization: str | None = Header(default=None)) -> str:
    """FastAPI dependency: the owner key this request may read and write."""
    if not auth_required():
        raise HTTPException(
            503,
            "server storage is not configured: set API_TOKENS on the backend",
        )
    owner = resolve_owner(authorization)
    if owner is None:
        raise HTTPException(
            401,
            "missing or invalid access token",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return owner


def warn_if_unconfigured() -> None:
    if not auth_required():
        # ASCII only: this lands in a console that may not be UTF-8 (a Windows
        # code page mangled the em dash into a replacement character).
        log.warning(
            "API_TOKENS is not set: server storage and PDF analysis are disabled. "
            "Generate one with `openssl rand -hex 24` and set API_TOKENS to enable them."
        )
