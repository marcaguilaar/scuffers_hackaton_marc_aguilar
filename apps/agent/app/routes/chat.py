"""POST /chat — corre el grafo LangGraph desde un mensaje libre.
POST /chat/resume — reanuda un grafo pausado tras decisión humana.
"""
from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from ..checkpoint import load, mark_resumed, mark_cancelled
from ..graph import graph


router = APIRouter(prefix="/chat", tags=["chat"])


class ChatIn(BaseModel):
    message: str


class ChatOut(BaseModel):
    tool_name: str
    tool_input: dict[str, Any]
    tool_output: dict[str, Any]
    requires_approval: bool
    motivo: str | None = None
    thread_id: str | None = None
    paused: bool


@router.post("", response_model=ChatOut)
async def chat(body: ChatIn) -> ChatOut:
    state = await graph.ainvoke({"message": body.message})
    return ChatOut(
        tool_name=state.get("tool_name", ""),
        tool_input=state.get("tool_input", {}),
        tool_output=state.get("tool_output", {}),
        requires_approval=bool(state.get("requires_approval")),
        motivo=state.get("motivo"),
        thread_id=state.get("thread_id"),
        paused=bool(state.get("thread_id")),
    )


class ResumeIn(BaseModel):
    thread_id: str
    decision: Literal["approve", "reject", "edit"]
    edited_payload: dict[str, Any] | None = None  # cuando decision=edit
    decided_by: str | None = None


class ResumeOut(BaseModel):
    thread_id: str
    estado: str
    final_output: dict[str, Any]


@router.post("/resume", response_model=ResumeOut)
async def resume(body: ResumeIn) -> ResumeOut:
    saved = load(body.thread_id)
    if not saved:
        raise HTTPException(404, "thread_id no encontrado")
    if saved["estado"] != "PAUSADO":
        raise HTTPException(409, f"checkpoint en estado {saved['estado']}")

    payload = saved["payload"]

    if body.decision == "reject":
        mark_cancelled(body.thread_id, decided_by=body.decided_by)
        return ResumeOut(
            thread_id=body.thread_id,
            estado="CANCELADO",
            final_output={
                **payload,
                "decision": "reject",
                "applied": False,
            },
        )

    final = dict(payload.get("tool_output") or {})
    if body.decision == "edit" and body.edited_payload:
        # Sobreescribe el `result` con el payload editado por el humano
        final["result"] = body.edited_payload
        final["edited"] = True
    final["decision"] = body.decision
    final["applied"] = True
    final["requiere_aprobacion_humana"] = False  # ya no, está aprobado

    mark_resumed(
        body.thread_id,
        decided_by=body.decided_by,
        decision_data={"decision": body.decision, "edited_payload": body.edited_payload},
    )
    return ResumeOut(thread_id=body.thread_id, estado="REANUDADO", final_output=final)
