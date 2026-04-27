"""priorizar_influencer — rankea influencers según presupuesto y datos de
ventas atribuidas. Combina señales numéricas (engagement, ventas, CPM) con
una justificación textual generada por Claude por cada top pick.

Nunca pide aprobación humana — es una herramienta de exploración.
"""
from __future__ import annotations

from pydantic import BaseModel
from sqlalchemy import text

from ..db import engine
from ..llm import claude_classify


SYSTEM = """Para cada influencer del listado generas una razón de 1 frase
en español que justifique el ranking en función del presupuesto, vertical
y métricas. Sé concreto: cita números."""


class PriorizarInput(BaseModel):
    presupuesto: float                  # EUR total disponible
    vertical: str | None = None         # ej. "streetwear", "music"
    top_n: int = 10


class InfluencerRanked(BaseModel):
    influencer_id: str
    handle: str
    nombre: str
    score: float
    razon: str


class PriorizarResult(BaseModel):
    presupuesto: float
    vertical: str | None
    ranking: list[InfluencerRanked]


class PriorizarOutput(BaseModel):
    result: PriorizarResult
    requiere_aprobacion_humana: bool = False
    motivo: str | None = None
    meta: dict


class _RazonesLote(BaseModel):
    razones: list[str]


def _score(row: dict, presupuesto: float) -> float:
    """Score determinista: engagement_rate, ventas atribuidas y CPM
    razonable. Normaliza para que esté en ~[0, 100]."""
    er = float(row.get("engagementRate") or 0) * 100         # 0–100
    sales = float(row.get("ventasAtribuidas") or 0)
    sales_norm = min(sales / max(presupuesto, 1), 5) * 10     # 0–50
    cpm = row.get("ultimoCpm")
    cpm_score = 0.0
    if cpm is not None and float(cpm) > 0:
        cpm_score = max(0, 30 - float(cpm))                   # CPMs altos penalizan
    return round(er + sales_norm + cpm_score, 2)


def _load(vertical: str | None) -> list[dict]:
    where = ""
    params: dict = {}
    if vertical:
        where = "WHERE LOWER(vertical) = LOWER(:v)"
        params["v"] = vertical
    with engine().connect() as conn:
        rows = conn.execute(
            text(
                f'''SELECT id, handle, nombre, plataforma, seguidores,
                           "engagementRate", vertical, ciudad,
                           "ultimoCpm", "ventasAtribuidas"
                    FROM "Influencer" {where}'''
            ),
            params,
        ).mappings().all()
    return [dict(r) for r in rows]


async def run(input: PriorizarInput) -> PriorizarOutput:
    rows = _load(input.vertical)
    scored = sorted(
        ((_score(r, input.presupuesto), r) for r in rows),
        key=lambda x: x[0],
        reverse=True,
    )[: input.top_n]

    if not scored:
        return PriorizarOutput(
            result=PriorizarResult(presupuesto=input.presupuesto, vertical=input.vertical, ranking=[]),
            meta={"reason": "no influencers en DB para esos filtros"},
        )

    listado = "\n".join(
        f"{i+1}. @{r['handle']} ({r['nombre']}) · {r.get('plataforma')} · "
        f"{r.get('seguidores'):,} seg · ER {float(r.get('engagementRate') or 0):.2%} · "
        f"ventas {float(r.get('ventasAtribuidas') or 0):.0f}€ · CPM {r.get('ultimoCpm') or '-'}€"
        for i, (_, r) in enumerate(scored)
    )
    user = (
        f"Presupuesto total: {input.presupuesto}€. Vertical: {input.vertical or 'cualquiera'}.\n\n"
        f"Top influencers (ya ordenados por score):\n{listado}\n\n"
        f"Devuelve un objeto con clave `razones` que sea un array con UNA frase por cada uno, "
        f"en el mismo orden."
    )
    razones, meta = await claude_classify(system=SYSTEM, user=user, schema=_RazonesLote)

    ranking: list[InfluencerRanked] = []
    for i, (score, r) in enumerate(scored):
        ranking.append(
            InfluencerRanked(
                influencer_id=r["id"],
                handle=r["handle"],
                nombre=r["nombre"],
                score=score,
                razon=razones.razones[i] if i < len(razones.razones) else "—",
            )
        )

    return PriorizarOutput(
        result=PriorizarResult(
            presupuesto=input.presupuesto, vertical=input.vertical, ranking=ranking
        ),
        meta=meta,
    )
