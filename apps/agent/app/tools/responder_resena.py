"""responder_resena — genera draft de respuesta a una reseña con tono de
marca Scuffers. SIEMPRE pide aprobación humana antes de publicar.

Modelo: Claude Sonnet 4.6.
"""
from __future__ import annotations

from pydantic import BaseModel
from sqlalchemy import text

from ..db import engine
from ..llm import claude_text


SYSTEM = """Eres el responsable de comunidad de Scuffers (streetwear español).

Tono Scuffers:
- Cercano y directo. Tuteo. Sin corporativo.
- No te disculpas en exceso: reconoces, propones acción.
- Si la queja es legítima, ofreces solución concreta (revisar pedido, talla,
  reposición, descuento). Si es injusta o trolleo, respondes con cabeza
  y elegancia, sin morder.
- Sin emojis salvo que el original los use.
- Máximo 4 líneas."""


class ResenaInput(BaseModel):
    resena_id: str


class ResenaResult(BaseModel):
    draft: str
    tono: str           # cercano, neutro, firme
    resena_original: str


class ResenaOutput(BaseModel):
    result: ResenaResult
    requiere_aprobacion_humana: bool
    motivo: str | None = None
    meta: dict


def _load_resena(resena_id: str) -> dict | None:
    with engine().connect() as conn:
        row = conn.execute(
            text(
                '''SELECT id, fuente, autor, estrellas, texto, "productoSku"
                   FROM "Resena" WHERE id = :rid'''
            ),
            {"rid": resena_id},
        ).mappings().first()
    return dict(row) if row else None


async def run(input: ResenaInput) -> ResenaOutput:
    resena = _load_resena(input.resena_id)
    if not resena:
        return ResenaOutput(
            result=ResenaResult(draft="(reseña no encontrada)", tono="neutro", resena_original=""),
            requiere_aprobacion_humana=True,
            motivo="reseña no encontrada",
            meta={},
        )

    estrellas = resena["estrellas"] or "—"
    sku = resena["productoSku"] or "—"
    user = (
        f"Reseña en {resena['fuente']} de @{resena['autor']} · "
        f"{estrellas}★ · producto {sku}\n\n"
        f"Texto original:\n{resena['texto']}\n\n"
        f"Devuelve el cuerpo de respuesta y, en una segunda línea aparte, "
        f"`Tono: <cercano|neutro|firme>`."
    )
    raw, meta = await claude_text(system=SYSTEM, user=user, max_tokens=400)

    # Parse tono al final
    lines = [l for l in raw.strip().splitlines() if l.strip()]
    tono = "cercano"
    body_lines = lines
    for i, l in enumerate(lines):
        if l.lower().startswith("tono:"):
            tono = l.split(":", 1)[1].strip().lower() or "cercano"
            body_lines = lines[:i]
            break

    return ResenaOutput(
        result=ResenaResult(
            draft="\n".join(body_lines).strip(),
            tono=tono,
            resena_original=resena["texto"],
        ),
        requiere_aprobacion_humana=True,
        motivo="HITL por defecto antes de publicar reseñas",
        meta=meta,
    )
