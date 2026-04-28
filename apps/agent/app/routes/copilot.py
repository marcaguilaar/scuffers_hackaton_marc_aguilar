"""POST /copilot/chat — un turno del ReAct loop."""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel

from ..copilot import chat


router = APIRouter(prefix="/copilot", tags=["copilot"])


class ChatMessage(BaseModel):
    role: str  # "user" | "assistant"
    content: str


class ChatIn(BaseModel):
    message: str
    history: list[ChatMessage] = []


@router.post("/chat")
def post_chat(body: ChatIn) -> dict[str, Any]:
    return chat(
        user_message=body.message,
        history=[m.model_dump() for m in body.history],
    )
