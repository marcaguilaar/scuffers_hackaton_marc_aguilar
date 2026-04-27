"""Entry point del agente.

Phase 1: solo /health.
Phase 2 monta los routers de los 5 tools y el grafo LangGraph.
"""
from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .routes.health import router as health_router

app = FastAPI(
    title="Scuffers Agent",
    description="LangGraph + Anthropic SDK · 5 tools + HITL checkpoint",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health_router)
