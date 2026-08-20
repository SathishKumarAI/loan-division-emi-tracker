"""Rate limiting for the one endpoint that costs real money per call.

A PDF analysis is a Claude request over text plus every page as an image. Left
unbounded, one token can run up an unbounded bill; the limit is what makes it
safe to hand a token to someone.

ponytail: fixed window, in-process. Correct for one uvicorn worker, which is
what the compose file runs. With several workers each gets its own allowance —
move the counter to Redis at that point.
"""
from __future__ import annotations

import os
import time
from collections import defaultdict, deque

from fastapi import HTTPException

# Calls per owner per window. 0 disables the limit.
def _limit() -> int:
    return int(os.environ.get("AI_RATE_LIMIT", "20"))


def _window() -> int:
    return int(os.environ.get("AI_RATE_WINDOW_SECONDS", "3600"))


_calls: dict[str, deque[float]] = defaultdict(deque)


def check(owner: str, now: float | None = None) -> None:
    """Record a call for `owner`; raise 429 when the window is full."""
    limit = _limit()
    if limit <= 0:
        return
    t = time.monotonic() if now is None else now
    q = _calls[owner]
    cutoff = t - _window()
    while q and q[0] < cutoff:
        q.popleft()
    if len(q) >= limit:
        retry = int(q[0] + _window() - t) + 1
        raise HTTPException(
            429,
            f"rate limit reached ({limit} analyses per {_window() // 60} min)",
            headers={"Retry-After": str(retry)},
        )
    q.append(t)


def reset() -> None:
    """Test hook — the counter is process-global."""
    _calls.clear()
