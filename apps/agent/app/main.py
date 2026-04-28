"""Entry point del agente.

Phase 1: solo /health.
Phase 2 monta los routers de los 5 tools y el grafo LangGraph.
"""
from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .routes.health import router as health_router
from .routes.tools import router as tools_router
from .routes.chat import router as chat_router
from .routes.ops import router as ops_router
from .routes.copilot import router as copilot_router

app = FastAPI(
    title="Scuffers Agent",
    description="LangGraph + Anthropic SDK · 5 tools + HITL checkpoint",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://localhost:3001",
        "http://localhost:3002",
        "http://localhost:3003",
    ],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health_router)
app.include_router(tools_router)
app.include_router(chat_router)
app.include_router(ops_router)
app.include_router(copilot_router)


@app.exception_handler(RuntimeError)
async def runtime_error_handler(request: Request, exc: RuntimeError):
    """Devuelve 503 con mensaje claro cuando falta una key crítica."""
    msg = str(exc)
    if "ANTHROPIC_API_KEY" in msg or "key" in msg.lower():
        return JSONResponse(
            status_code=503,
            content={"error": "llm_unavailable", "message": msg, "hint": "Pon ANTHROPIC_API_KEY en .env y reinicia el agente."},
        )
    return JSONResponse(status_code=500, content={"error": "runtime", "message": msg})
