"""Persistencia del estado del grafo cuando un tool pide aprobación humana.

La tabla `HitlCheckpoint` (gestionada por Prisma desde la web) guarda:
- threadId (cuid generado por nosotros)
- toolName (qué tool pidió pausa)
- payload (estado serializable del grafo en JSON)
- estado: PAUSADO -> REANUDADO/CANCELADO/EXPIRADO

El grafo serializa el state dict tal cual a `payload` y vuelve a cargarlo
en `resume()`. Es voluntariamente simple — el demo no necesita streaming
ni conversación multi-turno.
"""
from __future__ import annotations

import json
import secrets
from typing import Any

from sqlalchemy import text

from .db import engine


def _new_thread_id() -> str:
    """Genera un id estilo cuid corto sin dependencias."""
    return "thr_" + secrets.token_hex(12)


def save_pause(*, tool_name: str, payload: dict[str, Any], motivo: str | None = None) -> str:
    """Persiste un checkpoint pausado y devuelve el threadId."""
    thread_id = _new_thread_id()
    payload_json = json.dumps(payload, ensure_ascii=False, default=str)

    with engine().begin() as conn:
        conn.execute(
            text(
                '''INSERT INTO "HitlCheckpoint" (id, "threadId", estado, "toolName", payload, motivo, "updatedAt")
                   VALUES (:id, :tid, 'PAUSADO', :tn, CAST(:pl AS jsonb), :mt, NOW())'''
            ),
            {"id": thread_id, "tid": thread_id, "tn": tool_name, "pl": payload_json, "mt": motivo},
        )
    return thread_id


def load(thread_id: str) -> dict[str, Any] | None:
    """Carga el estado por threadId. None si no existe."""
    with engine().connect() as conn:
        row = conn.execute(
            text(
                '''SELECT estado, "toolName", payload, motivo
                   FROM "HitlCheckpoint" WHERE "threadId" = :tid'''
            ),
            {"tid": thread_id},
        ).mappings().first()
    if not row:
        return None
    return {
        "estado": row["estado"],
        "tool_name": row["toolName"],
        "payload": row["payload"],
        "motivo": row["motivo"],
    }


def mark_resumed(thread_id: str, *, decided_by: str | None, decision_data: dict[str, Any]) -> None:
    decision_json = json.dumps(decision_data, ensure_ascii=False, default=str)
    with engine().begin() as conn:
        conn.execute(
            text(
                '''UPDATE "HitlCheckpoint"
                   SET estado = 'REANUDADO',
                       "decidoBy" = :db,
                       "decisionAt" = NOW(),
                       "decisionData" = CAST(:dd AS jsonb),
                       "updatedAt" = NOW()
                   WHERE "threadId" = :tid'''
            ),
            {"db": decided_by, "dd": decision_json, "tid": thread_id},
        )


def mark_cancelled(thread_id: str, *, decided_by: str | None) -> None:
    with engine().begin() as conn:
        conn.execute(
            text(
                '''UPDATE "HitlCheckpoint"
                   SET estado = 'CANCELADO', "decidoBy" = :db, "decisionAt" = NOW(), "updatedAt" = NOW()
                   WHERE "threadId" = :tid'''
            ),
            {"db": decided_by, "tid": thread_id},
        )
