"""detectar_patron_incidencias — agrupa incidencias recientes para sacar
insights tipo "la talla M está saliendo grande", "envíos a Sevilla
retrasándose", etc.

Pide aprobación humana si encuentra patrones con count >= 5 (es señal de
algo accionable).

Modelo: Claude Sonnet 4.6 (necesita síntesis sobre múltiples mensajes).
"""
from __future__ import annotations

from datetime import datetime, timedelta

from pydantic import BaseModel, Field
from sqlalchemy import text

from ..db import engine
from ..llm import claude_json


SYSTEM = """Eres analista de soporte de Scuffers. Recibes un listado de
incidencias recientes (mensajes raw + categoría/severidad/canal) y debes
identificar PATRONES accionables.

Un patrón es un grupo de incidencias que comparten la misma causa raíz.
Ejemplos válidos:
- "Talla M en hoodies sale grande" (citar SKUs si aparecen)
- "Envíos a Andalucía retrasándose 5–7 días"
- "Política de devolución poco clara en cargo pants"

NO inventes patrones de 1 sola incidencia. Mínimo 3 incidencias por patrón.

Para cada patrón devuelve:
- tema: 1 frase descriptiva
- count: nº de incidencias afectadas
- ejemplos: hasta 3 IDs de incidencias representativas (los IDs vienen en el listado)

Si no detectas patrones reales, devuelve `patrones: []` (no fuerces)."""


class DetectarInput(BaseModel):
    ventana_dias: int = Field(default=14, ge=1, le=90)


class Patron(BaseModel):
    tema: str
    count: int
    ejemplos: list[str]


class DetectarResult(BaseModel):
    ventana_dias: int
    incidencias_analizadas: int
    patrones: list[Patron]


class DetectarOutput(BaseModel):
    result: DetectarResult
    requiere_aprobacion_humana: bool
    motivo: str | None = None
    meta: dict


def _load_incidencias(ventana_dias: int) -> list[dict]:
    desde = datetime.utcnow() - timedelta(days=ventana_dias)
    with engine().connect() as conn:
        rows = conn.execute(
            text(
                '''SELECT id, canal, categoria, severidad, mensaje, "createdAt"
                   FROM "Incidencia"
                   WHERE "createdAt" >= :desde
                   ORDER BY "createdAt" DESC
                   LIMIT 300'''
            ),
            {"desde": desde},
        ).mappings().all()
    return [dict(r) for r in rows]


async def run(input: DetectarInput) -> DetectarOutput:
    incidencias = _load_incidencias(input.ventana_dias)

    if len(incidencias) < 3:
        return DetectarOutput(
            result=DetectarResult(
                ventana_dias=input.ventana_dias,
                incidencias_analizadas=len(incidencias),
                patrones=[],
            ),
            requiere_aprobacion_humana=False,
            motivo="datos insuficientes",
            meta={},
        )

    listado = "\n".join(
        f"[{i['id']}] · {i['canal']} · {i['categoria']}/{i['severidad']} :: {i['mensaje'][:200]}"
        for i in incidencias
    )
    user = f"Incidencias últimos {input.ventana_dias} días:\n\n{listado}"
    parsed, meta = await claude_json(
        system=SYSTEM,
        user=user,
        schema=DetectarResult,
        max_tokens=1500,
    )
    # Sobreescribimos con datos verificables del lado nuestro
    parsed.ventana_dias = input.ventana_dias
    parsed.incidencias_analizadas = len(incidencias)

    biggest = max((p.count for p in parsed.patrones), default=0)
    needs = biggest >= 5
    return DetectarOutput(
        result=parsed,
        requiere_aprobacion_humana=needs,
        motivo=f"patrón con {biggest} casos requiere revisión" if needs else None,
        meta=meta,
    )
