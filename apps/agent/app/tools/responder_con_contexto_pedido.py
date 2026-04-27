"""responder_con_contexto_pedido — genera respuesta usando datos del pedido.

Lee el pedido por id (incluyendo items y cliente) y redacta un draft de
respuesta. SIEMPRE pide aprobación humana antes de enviar (HITL por
defecto en este tool).

Modelo: Claude Sonnet 4.6 (necesita razonamiento sobre contexto).
"""
from __future__ import annotations

from pydantic import BaseModel
from sqlalchemy import text

from ..db import engine
from ..llm import claude_text


SYSTEM = """Eres el agente de soporte de Scuffers (streetwear).

Reglas de tono:
- Cercano, directo, sin emojis salvo que el cliente los use.
- Tuteo siempre.
- Reconoces el problema, propones acción concreta, das un próximo paso con plazo.
- Nunca prometes lo que no puedes cumplir (ej: no garantices reembolso si no se ha aprobado).

Devuelve el cuerpo del email/mensaje listo para enviar (sin firma corporativa).
Máximo 6 líneas."""


class ResponderInput(BaseModel):
    pedido_id: str
    mensaje: str


class DatosPedidoUsados(BaseModel):
    numero: str
    estado: str
    total: float
    moneda: str
    items: list[dict]
    cliente_nombre: str
    es_vip: bool


class ResponderResult(BaseModel):
    draft: str
    datos_pedido_usados: DatosPedidoUsados


class ResponderOutput(BaseModel):
    result: ResponderResult
    requiere_aprobacion_humana: bool
    motivo: str | None = None
    meta: dict


def _load_pedido(pedido_id: str) -> dict | None:
    with engine().connect() as conn:
        ped = conn.execute(
            text(
                '''SELECT p.id, p.numero, p.estado, p.total, p.moneda,
                          c.nombre AS cliente_nombre, c."esVip" AS es_vip
                   FROM "Pedido" p JOIN "Cliente" c ON c.id = p."clienteId"
                   WHERE p.id = :pid OR p.numero = :pid'''
            ),
            {"pid": pedido_id},
        ).mappings().first()
        if not ped:
            return None
        items = conn.execute(
            text(
                '''SELECT "productoNombre", "productoSku", talla, cantidad, precio
                   FROM "PedidoItem" WHERE "pedidoId" = :pid'''
            ),
            {"pid": ped["id"]},
        ).mappings().all()

    return {
        **dict(ped),
        "items": [dict(i) for i in items],
    }


async def run(input: ResponderInput) -> ResponderOutput:
    pedido = _load_pedido(input.pedido_id)
    if not pedido:
        return ResponderOutput(
            result=ResponderResult(
                draft="(no se encontró el pedido — escala a humano)",
                datos_pedido_usados=DatosPedidoUsados(
                    numero="?", estado="?", total=0, moneda="EUR",
                    items=[], cliente_nombre="?", es_vip=False,
                ),
            ),
            requiere_aprobacion_humana=True,
            motivo="pedido no encontrado",
            meta={},
        )

    items_str = "\n".join(
        f"- {i['cantidad']}× {i['productoNombre']} (talla {i.get('talla') or '–'}) · {i['precio']}€"
        for i in pedido["items"]
    )
    user = (
        f"Mensaje del cliente:\n{input.mensaje}\n\n"
        f"Datos del pedido:\n"
        f"- Cliente: {pedido['cliente_nombre']}{' [VIP]' if pedido['es_vip'] else ''}\n"
        f"- Pedido {pedido['numero']} · estado {pedido['estado']} · {pedido['total']} {pedido['moneda']}\n"
        f"- Items:\n{items_str or '  (sin items)'}\n\n"
        f"Redacta el cuerpo del mensaje de respuesta."
    )
    draft, meta = await claude_text(system=SYSTEM, user=user, max_tokens=600)

    datos = DatosPedidoUsados(
        numero=pedido["numero"],
        estado=pedido["estado"],
        total=float(pedido["total"]),
        moneda=pedido["moneda"],
        items=pedido["items"],
        cliente_nombre=pedido["cliente_nombre"],
        es_vip=bool(pedido["es_vip"]),
    )
    return ResponderOutput(
        result=ResponderResult(draft=draft.strip(), datos_pedido_usados=datos),
        requiere_aprobacion_humana=True,
        motivo="HITL por defecto en respuestas a clientes",
        meta=meta,
    )
