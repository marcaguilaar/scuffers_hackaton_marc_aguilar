"""Endpoints del Ops Tower.

POST /ops/recompute        → corre el motor y devuelve TOP 10
GET  /ops/actions          → último batch persistido (cacheado)
POST /ops/actions/{id}/execute  → marca como ejecutada (HITL)
POST /ops/actions/{id}/dismiss  → descarta
"""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel

from ..ops_tower import (
    recompute,
    get_latest_actions,
    execute_action,
    dismiss_action,
    get_kpis,
    generate_draft_for_action,
    get_bulk_clusters,
    generate_bulk_draft,
    send_bulk,
)


router = APIRouter(prefix="/ops", tags=["ops"])


class RecomputeIn(BaseModel):
    traffic_multiplier: float = 1.0
    with_drafts: bool = True


@router.post("/recompute")
def post_recompute(body: RecomputeIn) -> dict[str, Any]:
    return recompute(body.traffic_multiplier, with_drafts=body.with_drafts).model_dump()


@router.get("/kpis")
def get_kpis_route() -> dict[str, Any]:
    return get_kpis()


@router.get("/actions")
def get_actions() -> dict[str, Any]:
    res = get_latest_actions()
    if res is None:
        return {"compute_batch_id": None, "actions": [], "meta": {"cached": True, "actions_in_db": 0}}
    return res.model_dump()


class ExecuteIn(BaseModel):
    decided_by: str = "humano"
    edited_body: str | None = None


@router.post("/actions/{action_id}/draft")
def post_generate_draft(action_id: str) -> dict[str, Any]:
    """Genera (o regenera) el draft de email/IG para una acción on-demand."""
    return generate_draft_for_action(action_id)


@router.post("/actions/{action_id}/execute")
def post_execute(action_id: str, body: ExecuteIn) -> dict[str, Any]:
    return execute_action(action_id, body.decided_by, body.edited_body)


class DismissIn(BaseModel):
    decided_by: str = "humano"
    reason: str | None = None


@router.post("/actions/{action_id}/dismiss")
def post_dismiss(action_id: str, body: DismissIn) -> dict[str, Any]:
    return dismiss_action(action_id, body.decided_by, body.reason)


# ───────── Bulk message clusters ─────────
@router.get("/bulk-clusters")
def get_bulk_clusters_route() -> dict[str, Any]:
    return {"clusters": get_bulk_clusters()}


@router.post("/bulk/{cluster_id}/draft")
def post_bulk_draft(cluster_id: str) -> dict[str, Any]:
    return generate_bulk_draft(cluster_id)


class BulkSendIn(BaseModel):
    body: str | None = None
    decided_by: str = "humano"


@router.post("/bulk/{cluster_id}/send")
def post_bulk_send(cluster_id: str, body: BulkSendIn) -> dict[str, Any]:
    return send_bulk(cluster_id, body.body, body.decided_by)
