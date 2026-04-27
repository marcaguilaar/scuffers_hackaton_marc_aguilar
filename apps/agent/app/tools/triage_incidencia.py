"""triage_incidencia — clasifica un mensaje entrante de soporte.

Decide categoría, severidad y acción sugerida. Si severidad >= ALTA pide
aprobación humana antes de cualquier respuesta automática.

Modelo: Claude Haiku 4.5 (clasificación rápida).
"""
from __future__ import annotations

from pydantic import BaseModel, Field
from typing import Literal

from ..llm import claude_classify


SYSTEM = """Eres el clasificador de soporte de Scuffers (streetwear).
Recibes un mensaje del cliente y debes asignar:
- categoria: TALLA, ENVIO, DEVOLUCION, CALIDAD, PAGO o OTRO.
- severidad: BAJA (queja menor), MEDIA (problema concreto resoluble),
  ALTA (cliente VIP, redes públicas, devolución cara, riesgo reputacional)
  o CRITICA (impago, fraude, abogados, daño físico, quejas masivas coordinadas).
- accion_sugerida: una frase imperativa corta describiendo el siguiente paso
  operativo (ej: "Comprobar tracking del pedido y proponer reembolso parcial").

Sé conciso. Español neutro."""


class TriageInput(BaseModel):
    mensaje: str
    cliente_id: str | None = None


class TriageResult(BaseModel):
    categoria: Literal["TALLA", "ENVIO", "DEVOLUCION", "CALIDAD", "PAGO", "OTRO"]
    severidad: Literal["BAJA", "MEDIA", "ALTA", "CRITICA"]
    accion_sugerida: str = Field(min_length=4)


class TriageOutput(BaseModel):
    result: TriageResult
    requiere_aprobacion_humana: bool
    motivo: str | None = None
    meta: dict


async def run(input: TriageInput) -> TriageOutput:
    parsed, meta = await claude_classify(
        system=SYSTEM,
        user=input.mensaje,
        schema=TriageResult,
    )
    needs = parsed.severidad in ("ALTA", "CRITICA")
    return TriageOutput(
        result=parsed,
        requiere_aprobacion_humana=needs,
        motivo=f"severidad {parsed.severidad}" if needs else None,
        meta=meta,
    )
