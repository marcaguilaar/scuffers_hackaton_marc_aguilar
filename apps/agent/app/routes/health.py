"""Endpoint /health del agente. Devuelve un payload agregado que la
landing de Next.js consume."""
from __future__ import annotations

import time
from typing import Any

import httpx
from fastapi import APIRouter

from ..settings import settings, has_anthropic, has_openai
from ..db import ping as db_ping

router = APIRouter()


async def _check_llm() -> dict[str, Any]:
    """Verifica que el agente puede llamar a un LLM. Intenta Anthropic primero;
    si falla y el fallback OpenAI/OpenRouter está activado, lo prueba.
    """
    t0 = time.perf_counter()

    if has_anthropic():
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
            if r.status_code == 200:
                return {
                    "ok": True,
                    "message": settings.anthropic_model_fast,
                    "provider": "anthropic",
                    "latencyMs": round((time.perf_counter() - t0) * 1000),
                }
        except Exception:
            pass  # cae al fallback

    # Fallback OpenAI/OpenRouter
    if settings.app_openai_fallback_enabled and has_openai():
        api_key = settings.app_openai_api_key or settings.app_openai_api_key_alt
        try:
            async with httpx.AsyncClient(timeout=10) as client:
                r = await client.post(
                    f"{settings.app_openai_base_url}/chat/completions",
                    headers={"authorization": f"Bearer {api_key}"},
                    json={
                        "model": settings.app_openai_model,
                        "messages": [{"role": "user", "content": "ok"}],
                        "max_tokens": 1,
                    },
                )
            latency = round((time.perf_counter() - t0) * 1000)
            if r.status_code == 200:
                return {
                    "ok": True,
                    "message": f"{settings.app_openai_model} (fallback)",
                    "provider": "openrouter",
                    "latencyMs": latency,
                }
            return {"ok": False, "message": f"fallback HTTP {r.status_code}", "latencyMs": latency}
        except Exception as e:
            return {"ok": False, "message": f"fallback: {e}", "latencyMs": round((time.perf_counter() - t0) * 1000)}

    return {"ok": False, "message": "sin Anthropic ni fallback OpenAI activado", "latencyMs": 0}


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
    llm = await _check_llm()
    db = _check_db()
    all_ok = llm["ok"] and db["ok"]
    msg = "agent up" if all_ok else "agent up · subsistemas con incidencias"
    if all_ok and llm.get("provider") == "openrouter":
        msg = f"agent up · LLM via {llm.get('provider')}"
    return {
        "status": "ok" if all_ok else "warn",
        "message": msg,
        "checks": {
            "llm": llm,
            "db": db,
        },
    }


@router.get("/")
async def root() -> dict[str, str]:
    return {"service": "scuffers-agent", "docs": "/docs", "health": "/health"}
