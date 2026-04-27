"""Endpoint /health del agente. Devuelve un payload agregado que la
landing de Next.js consume."""
from __future__ import annotations

import time
from typing import Any

import httpx
from fastapi import APIRouter

from ..settings import settings, has_anthropic
from ..db import ping as db_ping

router = APIRouter()


async def _check_anthropic() -> dict[str, Any]:
    """Llamada de 1 token a Haiku para verificar la key."""
    t0 = time.perf_counter()
    if not has_anthropic():
        return {"ok": False, "message": "ANTHROPIC_API_KEY vacía", "latencyMs": 0}
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            r = await client.post(
                "https://api.anthropic.com/v1/messages",
                headers={
                    "x-api-key": settings.anthropic_api_key,
                    "anthropic-version": "2023-06-01",
                    "content-type": "application/json",
                },
                json={
                    "model": settings.anthropic_model_fast,
                    "max_tokens": 1,
                    "messages": [{"role": "user", "content": "ok"}],
                },
            )
        latency = round((time.perf_counter() - t0) * 1000)
        if r.status_code != 200:
            return {"ok": False, "message": f"HTTP {r.status_code}", "latencyMs": latency}
        return {"ok": True, "message": settings.anthropic_model_fast, "latencyMs": latency}
    except Exception as e:
        return {"ok": False, "message": str(e), "latencyMs": round((time.perf_counter() - t0) * 1000)}


def _check_db() -> dict[str, Any]:
    t0 = time.perf_counter()
    try:
        db_ping()
        return {"ok": True, "message": "conectado", "latencyMs": round((time.perf_counter() - t0) * 1000)}
    except Exception as e:
        return {"ok": False, "message": str(e).split("\n")[0], "latencyMs": round((time.perf_counter() - t0) * 1000)}


@router.get("/health")
async def health() -> dict[str, Any]:
    """Devuelve estado agregado del agente: Anthropic + DB.

    El status global es 'ok' solo si ambos están en verde.
    """
    anthropic = await _check_anthropic()
    db = _check_db()
    all_ok = anthropic["ok"] and db["ok"]
    return {
        "status": "ok" if all_ok else "warn",
        "message": "agent up" if all_ok else "agent up · subsistemas con incidencias",
        "checks": {
            "anthropic": anthropic,
            "db": db,
        },
    }


@router.get("/")
async def root() -> dict[str, str]:
    return {"service": "scuffers-agent", "docs": "/docs", "health": "/health"}
