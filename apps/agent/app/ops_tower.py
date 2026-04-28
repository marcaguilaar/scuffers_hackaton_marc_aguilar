"""
Scuffers AI Ops Control Tower — motor.

Pipeline:
  1. Signal Engine (8 funciones SQL determinísticas) → ~25 candidatos.
  2. LLM Reasoner (Gemini via Vertex) → TOP 10 acciones JSON.
  3. Drafters (Gemini) → email/IG drafts pre-cacheados para acciones de comms.
  4. Persistencia en tabla Action.
"""
from __future__ import annotations

import asyncio
import json
import time
import uuid
from typing import Any

from google import genai
from google.genai import types as gtypes
from pydantic import BaseModel, Field
from sqlalchemy import text

from .db import engine
from .settings import settings


# ──────────────────────────────────────────────────────────────────
# Cliente Gemini (Vertex Express con API key)
# ──────────────────────────────────────────────────────────────────
_genai: genai.Client | None = None


def gemini() -> genai.Client:
    global _genai
    if _genai is None:
        if not settings.vertex_api_key:
            raise RuntimeError("VERTEX_API_KEY vacía — Ops Tower no puede operar")
        # Vertex Express usa api_key con vertexai=True
        try:
            _genai = genai.Client(vertexai=True, api_key=settings.vertex_api_key)
        except Exception:
            # Fallback a AI Studio (mismo SDK, distinto endpoint) por si la key es de AI Studio
            _genai = genai.Client(api_key=settings.vertex_api_key)
    return _genai


# ──────────────────────────────────────────────────────────────────
# Schemas
# ──────────────────────────────────────────────────────────────────
class Candidate(BaseModel):
    signal: str
    score: float
    suggested_action_type: str
    target_id: str
    target_kind: str
    vertical: str
    title_hint: str
    evidence: dict[str, Any]


class Action(BaseModel):
    id: str | None = None              # set en _persist_actions
    rank: int
    action_type: str
    target_id: str
    target_kind: str
    title: str
    reason: str
    expected_impact: str
    confidence: float
    owner: str
    automation_possible: bool
    vertical: str
    evidence: dict[str, Any] = Field(default_factory=dict)
    draft_channel: str | None = None
    draft_subject: str | None = None
    draft_body: str | None = None


class ActionsResponse(BaseModel):
    compute_batch_id: str
    traffic_multiplier: float
    actions: list[Action]
    meta: dict[str, Any]


SHIPPING_SUMMARY_KEY = "_batch_shipping_summary"


# ──────────────────────────────────────────────────────────────────
# 1 · Signal Engine — 8 funciones determinísticas
# ──────────────────────────────────────────────────────────────────
def _signal_stockout_imminent(traffic_multiplier: float) -> list[Candidate]:
    """SKUs en rotura inminente con campaña activa empujándolos."""
    sql = text("""
        SELECT i.sku, i."availableUnits" AS available, i."sellThroughRateLastHour" AS sth,
               i."productName" AS product_name, i."pageViewsLastHour" AS views,
               i."unitPrice" AS unit_price,
               c.id AS cid, c."campaignSource" AS source, c."campaignIntensity" AS intensity,
               c."budgetSpent" AS budget, c."targetCity" AS city
        FROM "Inventory" i
        LEFT JOIN "Campaign" c ON c."targetSku" = i.sku AND c.status = 'active'
        WHERE i."sellThroughRateLastHour" IS NOT NULL
    """)
    out: list[Candidate] = []
    with engine().connect() as conn:
        rows = conn.execute(sql).mappings().all()
    for r in rows:
        sth = float(r["sth"] or 0) * traffic_multiplier
        avail = int(r["available"])
        if sth <= 0:
            continue
        time_to_zero_min = (avail / max(sth, 0.01)) * 60
        score = 0.0
        if time_to_zero_min < 30 and r["cid"]:
            score = 0.95
        elif time_to_zero_min < 60 and r["cid"]:
            score = 0.85
        elif time_to_zero_min < 60:
            score = 0.55
        elif time_to_zero_min < 120 and r["cid"]:
            score = 0.55
        else:
            continue
        out.append(Candidate(
            signal="stockout_imminent",
            score=score,
            suggested_action_type="pause_campaign" if r["cid"] else "alert_restock",
            target_id=r["cid"] or r["sku"],
            target_kind="campaign" if r["cid"] else "sku",
            vertical="campaigns" if r["cid"] else "operations",
            title_hint=f"{'Pausar campaña' if r['cid'] else 'Alerta restock'} — {r['product_name']}",
            evidence={
                "sku": r["sku"],
                "product_name": r["product_name"],
                "available_units": avail,
                "sell_through_per_hour": float(r["sth"] or 0),
                "minutes_to_stockout": round(time_to_zero_min),
                "page_views_last_hour": r["views"],
                "campaign_id": r["cid"],
                "campaign_source": r["source"],
                "campaign_intensity": r["intensity"],
                "campaign_budget_spent_eur": float(r["budget"] or 0) if r["cid"] else None,
                "campaign_city": r["city"],
                "unit_price_eur": float(r["unit_price"] or 0),
                "traffic_multiplier_applied": traffic_multiplier,
            },
        ))
    return out


def _signal_campaign_misfire() -> list[Candidate]:
    """Campañas activas con conversión < 60% del baseline de su categoría."""
    sql = text("""
        SELECT c.id, c."campaignSource" AS source, c."conversionRate" AS conv,
               c."budgetSpent" AS budget, c."targetSku" AS sku, c."targetCity" AS city,
               c."campaignIntensity" AS intensity,
               i."productName" AS product_name, i."category" AS category
        FROM "Campaign" c
        LEFT JOIN "Inventory" i ON i.sku = c."targetSku"
        WHERE c.status = 'active'
    """)
    cat_sql = text("""
        SELECT category, AVG("conversionRateLastHour") AS avg_conv
        FROM "Inventory" WHERE category IS NOT NULL
        GROUP BY category
    """)
    out: list[Candidate] = []
    with engine().connect() as conn:
        rows = conn.execute(sql).mappings().all()
        cat_rows = conn.execute(cat_sql).mappings().all()
    conv_by_cat = {r["category"]: float(r["avg_conv"] or 0.04) for r in cat_rows}
    for r in rows:
        conv = float(r["conv"] or 0)
        baseline = conv_by_cat.get(r["category"], 0.04)
        budget = float(r["budget"] or 0)
        if budget < 100 or baseline <= 0:
            continue
        ratio = conv / baseline
        if ratio < 0.7:
            score = min(0.4 + (1 - ratio) * 0.4, 0.85)
            out.append(Candidate(
                signal="campaign_misfire",
                score=score,
                suggested_action_type="pause_or_revise_campaign",
                target_id=r["id"],
                target_kind="campaign",
                vertical="campaigns",
                title_hint=f"Revisar {r['source']} → {r['product_name']}",
                evidence={
                    "campaign_id": r["id"],
                    "campaign_source": r["source"],
                    "conversion_rate": conv,
                    "category_baseline": round(baseline, 4),
                    "ratio_to_baseline": round(ratio, 2),
                    "budget_spent_eur": budget,
                    "intensity": r["intensity"],
                    "city": r["city"],
                    "target_sku": r["sku"],
                    "product_name": r["product_name"],
                },
            ))
    return out


def _signal_vip_at_risk() -> list[Candidate]:
    """VIP / at_risk con ticket abierto (sentiment negative o urgency alta)."""
    sql = text("""
        SELECT t.id AS ticket_id, t.urgency, t.sentiment, t.channel, t.message,
               t."orderId" AS order_id, t."customerId" AS customer_id,
               c."isVip", c."customerSegment" AS segment, c."customerLifetimeValue" AS ltv,
               c."preferredCity" AS city, c."customerOrdersCount" AS orders_count
        FROM "Ticket" t
        JOIN "Customer" c ON c.id = t."customerId"
        WHERE (c."isVip" = true OR c."customerSegment" = 'at_risk_customer')
          AND t."resolvedAt" IS NULL
    """)
    out: list[Candidate] = []
    with engine().connect() as conn:
        rows = conn.execute(sql).mappings().all()
    for r in rows:
        ltv = float(r["ltv"] or 0)
        score = 0.5
        if r["isVip"]:
            score += 0.2
        if r["urgency"] == "urgent":
            score += 0.2
        elif r["urgency"] == "high":
            score += 0.1
        if r["sentiment"] == "negative":
            score += 0.1
        if score < 0.65:
            continue
        out.append(Candidate(
            signal="vip_at_risk",
            score=min(score, 0.95),
            suggested_action_type="contact_proactive",
            target_id=r["customer_id"],
            target_kind="customer",
            vertical="customers",
            title_hint=f"Contacto proactivo {r['customer_id']}",
            evidence={
                "ticket_id": r["ticket_id"],
                "order_id": r["order_id"],
                "customer_id": r["customer_id"],
                "ltv": ltv,
                "is_vip": bool(r["isVip"]),
                "segment": r["segment"],
                "ticket_urgency": r["urgency"],
                "ticket_sentiment": r["sentiment"],
                "channel": r["channel"],
                "city": r["city"],
                "message": r["message"],
                "orders_count": r["orders_count"],
            },
        ))
    return out


def _signal_ticket_urgent() -> list[Candidate]:
    """Tickets urgent o high+negative que NO sean ya VIP/at-risk (ya cubiertos arriba)."""
    sql = text("""
        SELECT t.id, t.urgency, t.sentiment, t.channel, t.message,
               t."orderId" AS order_id, t."customerId" AS customer_id,
               c."isVip", c."customerSegment" AS segment, c."customerLifetimeValue" AS ltv
        FROM "Ticket" t
        LEFT JOIN "Customer" c ON c.id = t."customerId"
        WHERE t."resolvedAt" IS NULL
          AND (t.urgency = 'urgent' OR (t.urgency = 'high' AND t.sentiment = 'negative'))
          AND COALESCE(c."isVip", false) = false
          AND COALESCE(c."customerSegment", '') != 'at_risk_customer'
    """)
    out: list[Candidate] = []
    with engine().connect() as conn:
        rows = conn.execute(sql).mappings().all()
    for r in rows:
        score = 0.55 if r["urgency"] == "high" else 0.7
        if r["sentiment"] == "negative":
            score += 0.1
        out.append(Candidate(
            signal="ticket_urgent",
            score=min(score, 0.85),
            suggested_action_type="escalate_ticket",
            target_id=r["id"],
            target_kind="ticket",
            vertical="customers",
            title_hint=f"Escalar {r['id']} ({r['channel']})",
            evidence={
                "ticket_id": r["id"],
                "channel": r["channel"],
                "urgency": r["urgency"],
                "sentiment": r["sentiment"],
                "message": r["message"],
                "order_id": r["order_id"],
                "customer_id": r["customer_id"],
                "ltv": float(r["ltv"] or 0),
            },
        ))
    return out


def _signal_silent_negative_pattern() -> list[Candidate]:
    """Cluster de tickets con la misma frase → señal sistémica."""
    sql = text("""
        SELECT message, COUNT(*) AS n, ARRAY_AGG(id) AS ticket_ids,
               ARRAY_AGG("orderId") AS order_ids
        FROM "Ticket"
        WHERE "resolvedAt" IS NULL
        GROUP BY message
        HAVING COUNT(*) >= 3
    """)
    out: list[Candidate] = []
    with engine().connect() as conn:
        rows = conn.execute(sql).mappings().all()
    for r in rows:
        n = int(r["n"])
        score = min(0.55 + n * 0.05, 0.85)
        token = abs(hash(r["message"])) % (10**8)
        out.append(Candidate(
            signal="silent_negative_pattern",
            score=score,
            suggested_action_type="proactive_comms",
            target_id=f"pattern-{token}",
            target_kind="pattern",
            vertical="customers",
            title_hint=f"{n} clientes repiten misma queja",
            evidence={
                "message_template": r["message"],
                "tickets_affected": list(r["ticket_ids"]),
                "orders_affected": list(r["order_ids"]),
                "count": n,
            },
        ))
    return out


def _signal_order_priority_compound() -> list[Candidate]:
    """Pedidos VIP + express + SKU presionado → priorizar fulfillment."""
    sql = text("""
        SELECT o.id, o."customerId", o."shippingMethod", o."orderValue", o."shippingCity",
               c."isVip", c."customerLifetimeValue" AS ltv, c."customerSegment" AS segment,
               ARRAY_AGG(oi.sku) AS skus,
               ARRAY_AGG(oi."productName") AS product_names,
               MIN(i."availableUnits") AS min_avail
        FROM "Order" o
        JOIN "Customer" c ON c.id = o."customerId"
        JOIN "OrderItem" oi ON oi."orderId" = o.id
        LEFT JOIN "Inventory" i ON i.sku = oi.sku
        WHERE o."orderStatus" IN ('paid', 'processing')
          AND (c."isVip" = true OR o."shippingMethod" = 'express')
        GROUP BY o.id, c."isVip", c."customerLifetimeValue", c."customerSegment"
    """)
    out: list[Candidate] = []
    with engine().connect() as conn:
        rows = conn.execute(sql).mappings().all()
    for r in rows:
        score = 0.0
        if r["isVip"]:
            score += 0.3
        if r["shippingMethod"] == "express":
            score += 0.2
        min_avail = r["min_avail"]
        if min_avail is not None and int(min_avail) < 10:
            score += 0.3
        if min_avail is not None and int(min_avail) < 3:
            score += 0.1
        if score < 0.6:
            continue
        out.append(Candidate(
            signal="order_priority_compound",
            score=min(score, 0.88),
            suggested_action_type="prioritize_fulfillment",
            target_id=r["id"],
            target_kind="order",
            vertical="operations",
            title_hint=f"Priorizar {r['id']}",
            evidence={
                "order_id": r["id"],
                "customer_id": r["customerId"],
                "is_vip": bool(r["isVip"]),
                "ltv": float(r["ltv"] or 0),
                "shipping_method": r["shippingMethod"],
                "shipping_city": r["shippingCity"],
                "order_value_eur": float(r["orderValue"] or 0),
                "skus": list(r["skus"]),
                "product_names": list(r["product_names"]),
                "min_available_in_order": min_avail,
            },
        ))
    return out


def _signal_order_suspicious() -> list[Candidate]:
    """At-risk + retornos + monto alto → revisión manual antes de cobrar/enviar."""
    sql = text("""
        SELECT o.id, o."orderValue", o."shippingMethod", o."customerId",
               c."customerSegment" AS segment, c."customerReturnsCount" AS returns,
               c."customerOrdersCount" AS orders_count, c."customerLifetimeValue" AS ltv
        FROM "Order" o
        JOIN "Customer" c ON c.id = o."customerId"
        WHERE o."orderStatus" IN ('paid', 'processing')
          AND c."customerSegment" = 'at_risk_customer'
          AND c."customerReturnsCount" >= 2
          AND o."orderValue" > 50
    """)
    out: list[Candidate] = []
    with engine().connect() as conn:
        rows = conn.execute(sql).mappings().all()
    for r in rows:
        score = min(0.55 + 0.05 * float(r["returns"] or 0), 0.8)
        if r["shippingMethod"] == "express":
            score = min(score + 0.1, 0.85)
        out.append(Candidate(
            signal="order_suspicious",
            score=score,
            suggested_action_type="manual_review",
            target_id=r["id"],
            target_kind="order",
            vertical="operations",
            title_hint=f"Revisar {r['id']} (cliente at-risk)",
            evidence={
                "order_id": r["id"],
                "customer_id": r["customerId"],
                "segment": r["segment"],
                "returns_count": r["returns"],
                "orders_count": r["orders_count"],
                "ltv": float(r["ltv"] or 0),
                "order_value_eur": float(r["orderValue"] or 0),
                "shipping_method": r["shippingMethod"],
            },
        ))
    return out


def _signal_campaign_size_redirect() -> list[Candidate]:
    """Talla rota con campaña activa → 1 candidato por campaña sugiriendo la talla con MÁS stock alternativo."""
    # Window function para coger solo la mejor alternativa (más stock) por campaña.
    sql = text("""
        WITH ranked AS (
            SELECT c.id AS campaign_id, c."campaignSource" AS source,
                   i_target.sku AS target_sku, i_target."availableUnits" AS target_avail,
                   i_target."productName" AS product_name, i_target.size AS target_size,
                   i_other.sku AS alt_sku, i_other."availableUnits" AS alt_avail,
                   i_other.size AS alt_size,
                   ROW_NUMBER() OVER (
                       PARTITION BY c.id
                       ORDER BY i_other."availableUnits" DESC
                   ) AS rn
            FROM "Campaign" c
            JOIN "Inventory" i_target ON i_target.sku = c."targetSku"
            JOIN "Inventory" i_other ON i_other."productName" = i_target."productName"
              AND i_other.sku != i_target.sku
              AND i_other."availableUnits" >= 10
            WHERE c.status = 'active'
              AND i_target."availableUnits" < 10
        )
        SELECT * FROM ranked WHERE rn = 1
    """)
    out: list[Candidate] = []
    with engine().connect() as conn:
        rows = conn.execute(sql).mappings().all()
    for r in rows:
        out.append(Candidate(
            signal="campaign_size_redirect",
            score=0.72,
            suggested_action_type="redirect_traffic",
            target_id=r["campaign_id"],
            target_kind="campaign",
            vertical="campaigns",
            title_hint=f"Redirigir {r['source']} → talla {r['alt_size']}",
            evidence={
                "campaign_id": r["campaign_id"],
                "current_target_sku": r["target_sku"],
                "current_target_size": r["target_size"],
                "current_target_available": r["target_avail"],
                "suggested_target_sku": r["alt_sku"],
                "suggested_target_size": r["alt_size"],
                "suggested_target_available": r["alt_avail"],
                "product_name": r["product_name"],
            },
        ))
    return out


def compute_candidates(traffic_multiplier: float = 1.0) -> list[Candidate]:
    cands: list[Candidate] = []
    cands.extend(_signal_stockout_imminent(traffic_multiplier))
    cands.extend(_signal_campaign_misfire())
    cands.extend(_signal_vip_at_risk())
    cands.extend(_signal_ticket_urgent())
    cands.extend(_signal_silent_negative_pattern())
    cands.extend(_signal_order_priority_compound())
    cands.extend(_signal_order_suspicious())
    cands.extend(_signal_campaign_size_redirect())
    cands.sort(key=lambda c: c.score, reverse=True)
    return cands


# ──────────────────────────────────────────────────────────────────
# 1.b · Enriquecimiento con Shipping API (cambio del reto)
# ──────────────────────────────────────────────────────────────────
def _signals_from_shipping(shipping_data: dict[str, dict[str, Any]],
                           covered_orders: set[str]) -> list[Candidate]:
    """Crea candidatos NUEVOS a partir de la API de envíos.
    Solo emite candidato si el order_id NO está ya cubierto por
    otra señal — evita duplicar acciones sobre el mismo target."""
    from .shipping import HARD_STATES

    out: list[Candidate] = []
    for order_id, ship in shipping_data.items():
        if order_id in covered_orders:
            continue

        status = (ship.get("shipping_status") or "").lower()
        delay_risk = float(ship.get("delay_risk") or 0)
        delay_reason = ship.get("delay_reason") or "unknown"
        eta = ship.get("estimated_delivery_date")
        attempts = int(ship.get("delivery_attempts") or 0)
        manual_review = bool(ship.get("requires_manual_review"))

        evidence_base = {
            "order_id": order_id,
            "shipping_status": status,
            "delay_risk": delay_risk,
            "delay_reason": delay_reason,
            "estimated_delivery_date": eta,
            "delivery_attempts": attempts,
            "requires_manual_review": manual_review,
            "source": "shipping_api",
        }

        # Estados duros — máxima prioridad
        if status in HARD_STATES:
            score = 0.92 if status == "lost" else 0.85
            out.append(Candidate(
                signal="shipping_hard_state",
                score=score,
                suggested_action_type="contact_proactive",
                target_id=order_id,
                target_kind="order",
                vertical="customers",
                title_hint=f"Pedido {order_id} en estado {status}",
                evidence=evidence_base,
            ))
            continue

        # Delay risk crítico
        if delay_risk >= 0.7:
            out.append(Candidate(
                signal="shipping_critical_delay",
                score=min(0.6 + delay_risk * 0.3, 0.92),
                suggested_action_type="contact_proactive",
                target_id=order_id,
                target_kind="order",
                vertical="customers",
                title_hint=f"Aviso preventivo de retraso · {order_id}",
                evidence=evidence_base,
            ))
            continue

        # requires_manual_review flagged por la API
        if manual_review:
            out.append(Candidate(
                signal="shipping_manual_review",
                score=0.7,
                suggested_action_type="manual_review",
                target_id=order_id,
                target_kind="order",
                vertical="operations",
                title_hint=f"Revisar manualmente {order_id} (flag de logística)",
                evidence=evidence_base,
            ))

    return out


def _enrich_candidates(candidates: list[Candidate],
                       shipping_data: dict[str, dict[str, Any]]) -> list[Candidate]:
    """Inyecta info de shipping en evidence de candidatos que tengan order_id.
    También ajusta el score: si el pedido ya está delivered, baja el score
    (no hay urgencia); si tiene delay_risk alto, lo sube."""
    from .shipping import DELIVERED_STATES, HARD_STATES

    for c in candidates:
        order_id = c.evidence.get("order_id") if isinstance(c.evidence, dict) else None
        if not order_id or order_id not in shipping_data:
            continue
        ship = shipping_data[order_id]
        c.evidence["shipping_status"] = ship.get("shipping_status")
        c.evidence["delay_risk"] = ship.get("delay_risk")
        c.evidence["delay_reason"] = ship.get("delay_reason")
        c.evidence["estimated_delivery_date"] = ship.get("estimated_delivery_date")
        c.evidence["delivery_attempts"] = ship.get("delivery_attempts")
        c.evidence["requires_manual_review"] = ship.get("requires_manual_review")

        # Ajuste de score:
        status = (ship.get("shipping_status") or "").lower()
        delay_risk = float(ship.get("delay_risk") or 0)
        if status in DELIVERED_STATES:
            # Ya entregado → la urgencia baja drásticamente
            c.score = max(c.score - 0.35, 0.2)
            c.evidence["_shipping_score_adjustment"] = "delivered_lowered"
        elif status in HARD_STATES:
            c.score = min(c.score + 0.2, 0.95)
            c.evidence["_shipping_score_adjustment"] = "hard_state_boosted"
        elif delay_risk >= 0.6:
            c.score = min(c.score + 0.1, 0.92)
            c.evidence["_shipping_score_adjustment"] = "delay_risk_boosted"

    return candidates


# ──────────────────────────────────────────────────────────────────
# 2 · LLM Reasoner — pasa candidatos a Gemini, recibe TOP 10
# ──────────────────────────────────────────────────────────────────
REASONER_SYSTEM = """Eres el director de operaciones de Scuffers durante un drop de alta demanda.

Recibes una lista de CANDIDATOS detectados por un motor de señales. Cada candidato trae:
- una señal (con score 0-1) que lo detectó
- evidencia con números crudos del sistema (puede incluir datos de la Shipping API:
  shipping_status, delay_risk, delay_reason, estimated_delivery_date, delivery_attempts,
  requires_manual_review)
- un tipo de acción sugerido

Si un candidato tiene `shipping_status: delivered`, su URGENCIA BAJA (ya está entregado).
Si tiene `shipping_status: lost/exception/returned_to_sender`, MÁXIMA PRIORIDAD.
Si tiene `delay_risk >= 0.6`, citalo en el reason.

Tu trabajo: devolver EXACTAMENTE las acciones más importantes que el equipo debe ejecutar AHORA.

Criterios:
- IMPACTO: prioriza lo que afecta más € o más clientes en juego.
- URGENCIA: lo que se rompe en minutos > en horas.
- DEDUPLICA: si dos candidatos resuelven la misma raíz, escoge el más fuerte y descarta el otro.
- DESCARTA candidatos con score bajo y poco impacto real.
- Devuelve un máximo de 10 acciones (puedes devolver menos si no hay 10 con impacto real).

Para cada acción incluye:
- rank (1 = más urgente)
- action_type (usa el sugerido salvo que otro tenga más sentido)
- target_id, target_kind
- title (corto, español, IMPERATIVO: "Pausar TikTok HOODIE-BLK-M")
- reason (1-2 frases citando NÚMEROS REALES de la evidencia: "stock 2 uds, sell-through 0.825/h, campaña TikTok very_high €4.200 sigue activa")
- expected_impact (1 frase sobre lo que se evita o se gana, en € o clientes o CSAT)
- confidence (0-1)
- owner: "operations" | "marketing" | "customer-care"
- automation_possible: true | false
- vertical: "campaigns" | "customers" | "operations"

Devuelve JSON con la forma exacta:
{"actions": [{...}]}

Sin markdown, sin texto fuera del JSON. NUNCA inventes números que no estén en la evidencia."""


def rank_with_llm(candidates: list[Candidate], traffic_multiplier: float) -> tuple[list[Action], dict[str, Any]]:
    if not candidates:
        return [], {"reason": "no_candidates"}

    payload = [c.model_dump() for c in candidates]
    user_prompt = (
        f"TRAFFIC MULTIPLIER: {traffic_multiplier}x\n"
        f"CANDIDATOS ({len(payload)}):\n"
        f"{json.dumps(payload, ensure_ascii=False, default=str, indent=2)}"
    )

    t0 = time.perf_counter()
    response = gemini().models.generate_content(
        model=settings.vertex_model_reasoner,
        contents=user_prompt,
        config=gtypes.GenerateContentConfig(
            system_instruction=REASONER_SYSTEM,
            temperature=0.2,
            response_mime_type="application/json",
            # Desactivar thinking → respuesta directa, ~5x más rápido para JSON estructurado
            thinking_config=gtypes.ThinkingConfig(thinking_budget=0),
        ),
    )
    latency_ms = round((time.perf_counter() - t0) * 1000)

    raw = response.text or ""
    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError as e:
        # Fallback: ranking determinístico por score
        return _fallback_ranking(candidates), {"error": f"llm_json: {e}", "raw": raw[:500], "latency_ms": latency_ms}

    actions_data = parsed.get("actions", [])
    actions: list[Action] = []
    cands_by_id = {c.target_id: c for c in candidates}
    for a in actions_data[:10]:
        # Merge evidence del candidato por target_id si coincide
        target_id = a.get("target_id", "")
        evidence = cands_by_id[target_id].evidence if target_id in cands_by_id else {}
        # Defaults defensivos
        actions.append(Action(
            rank=int(a.get("rank", 0)),
            action_type=str(a.get("action_type", "manual_review")),
            target_id=target_id,
            target_kind=str(a.get("target_kind", "unknown")),
            title=str(a.get("title", "Sin título")),
            reason=str(a.get("reason", "")),
            expected_impact=str(a.get("expected_impact", "")),
            confidence=float(a.get("confidence", 0.5)),
            owner=str(a.get("owner", "operations")),
            automation_possible=bool(a.get("automation_possible", True)),
            vertical=str(a.get("vertical", "operations")),
            evidence=evidence,
        ))
    actions.sort(key=lambda x: x.rank)
    meta = {
        "model": settings.vertex_model_reasoner,
        "latency_ms": latency_ms,
        "candidates_in": len(candidates),
        "actions_out": len(actions),
        "input_tokens": getattr(response.usage_metadata, "prompt_token_count", None) if response.usage_metadata else None,
        "output_tokens": getattr(response.usage_metadata, "candidates_token_count", None) if response.usage_metadata else None,
    }
    return actions, meta


def _fallback_ranking(candidates: list[Candidate]) -> list[Action]:
    """Si Gemini falla, devolvemos top-10 por score con título genérico."""
    out: list[Action] = []
    for i, c in enumerate(candidates[:10], 1):
        out.append(Action(
            rank=i,
            action_type=c.suggested_action_type,
            target_id=c.target_id,
            target_kind=c.target_kind,
            title=c.title_hint,
            reason=f"Señal {c.signal} con score {c.score:.2f}.",
            expected_impact="Evitar incidencia operativa.",
            confidence=c.score,
            owner={"campaigns": "marketing", "customers": "customer-care", "operations": "operations"}.get(c.vertical, "operations"),
            automation_possible=True,
            vertical=c.vertical,
            evidence=c.evidence,
        ))
    return out


# ──────────────────────────────────────────────────────────────────
# 3 · Drafters — generan email/IG drafts pre-cacheados
# ──────────────────────────────────────────────────────────────────
DRAFTER_SYSTEM_EMAIL = """Eres el responsable de atención al cliente de Scuffers.

Tono Scuffers:
- Editorial, directo, sin floreos. Tuteo. Sin emojis.
- Reconoces el problema, propones acción concreta, das próximo paso con plazo.
- Nunca prometes lo que no puedes cumplir.
- Máximo 5 líneas de cuerpo.

Devuelve JSON con la forma:
{"subject": "...", "body": "..."}

Subject corto en castellano. Body en plain text con saltos de línea \\n. Sin firma (la mete el sistema). Sin markdown."""


DRAFTER_SYSTEM_IG = """Eres el equipo de comunidad de Scuffers respondiendo en Instagram DM.

Tono:
- Cercano, directo, sin floreos. Tuteo. Sin emojis salvo que el cliente los use.
- 2-4 mensajes cortos máximo, separados por \\n\\n para que se rendericen como burbujas distintas.
- Reconoces el problema, propones acción concreta, das próximo paso.
- Nunca prometes lo que no puedes cumplir.

Devuelve JSON con la forma:
{"subject": "", "body": "mensaje 1\\n\\nmensaje 2"}

Subject vacío (no aplica en IG). Sin firma. Sin markdown."""


def _draft_one(action: Action) -> dict[str, str | None]:
    """Genera un draft email o IG según el canal del ticket."""
    channel = (action.evidence.get("channel") or "email").lower()
    is_ig = channel == "instagram_dm"
    system = DRAFTER_SYSTEM_IG if is_ig else DRAFTER_SYSTEM_EMAIL

    # Contexto del cliente para el draft
    ctx = {
        "customer_id": action.evidence.get("customer_id"),
        "is_vip": action.evidence.get("is_vip"),
        "ltv_eur": action.evidence.get("ltv"),
        "order_id": action.evidence.get("order_id"),
        "ticket_message": action.evidence.get("message") or action.evidence.get("message_template"),
        "title_de_la_accion": action.title,
        "expected_impact": action.expected_impact,
    }
    user = (
        f"Genera la respuesta para esta situación:\n"
        f"{json.dumps(ctx, ensure_ascii=False, default=str)}"
    )
    try:
        resp = gemini().models.generate_content(
            model=settings.vertex_model_drafter,
            contents=user,
            config=gtypes.GenerateContentConfig(
                system_instruction=system,
                temperature=0.4,
                response_mime_type="application/json",
                thinking_config=gtypes.ThinkingConfig(thinking_budget=0),
            ),
        )
        data = json.loads(resp.text or "{}")
        return {
            "channel": "instagram_dm" if is_ig else "email",
            "subject": data.get("subject") if not is_ig else None,
            "body": data.get("body", ""),
        }
    except Exception as e:
        return {"channel": "instagram_dm" if is_ig else "email", "subject": None, "body": f"[error generando draft: {e}]"}


def generate_draft_for_action(action_id: str) -> dict[str, Any]:
    """Genera el draft de una acción ya persistida — bajo demanda al abrir el modal."""
    with engine().connect() as conn:
        row = conn.execute(text(
            'SELECT id, "actionType", title, "expectedImpact", evidence FROM "Action" WHERE id = :id'
        ), {"id": action_id}).mappings().first()
    if not row:
        return {"ok": False, "error": "action not found"}

    evidence = row["evidence"] if isinstance(row["evidence"], dict) else json.loads(row["evidence"] or "{}")
    fake_action = Action(
        id=row["id"],
        rank=0,
        action_type=row["actionType"],
        target_id="",
        target_kind="",
        title=row["title"],
        reason="",
        expected_impact=row["expectedImpact"],
        confidence=0.0,
        owner="",
        automation_possible=True,
        vertical="",
        evidence=evidence,
    )
    draft = _draft_one(fake_action)

    # Persistimos el draft en la fila
    with engine().begin() as conn:
        conn.execute(text(
            'UPDATE "Action" SET "draftChannel" = :ch, "draftSubject" = :sub, "draftBody" = :body '
            'WHERE id = :id'
        ), {"ch": draft.get("channel"), "sub": draft.get("subject"), "body": draft.get("body"), "id": action_id})

    return {
        "ok": True,
        "draft_channel": draft.get("channel"),
        "draft_subject": draft.get("subject"),
        "draft_body": draft.get("body"),
    }


def precompute_drafts(actions: list[Action]) -> list[Action]:
    """Para acciones de comms, precachea el draft. Paralelizado con ThreadPool."""
    from concurrent.futures import ThreadPoolExecutor

    targets = {"contact_proactive", "escalate_ticket", "proactive_comms"}
    to_draft = [(i, a) for i, a in enumerate(actions) if a.action_type in targets]
    if not to_draft:
        return actions

    with ThreadPoolExecutor(max_workers=min(len(to_draft), 6)) as ex:
        results = list(ex.map(lambda pair: (pair[0], _draft_one(pair[1])), to_draft))

    for idx, draft in results:
        a = actions[idx]
        a.draft_channel = draft.get("channel")
        a.draft_subject = draft.get("subject")
        a.draft_body = draft.get("body")
    return actions


def _attach_batch_shipping_summary(actions: list[Action], shipping_meta: dict[str, Any]) -> list[Action]:
    """Persiste un snapshot del shipping batch dentro de evidence para poder
    reconstruir KPIs aunque el proceso del agent se reinicie."""
    if not actions or not shipping_meta.get("enabled"):
        return actions

    summary = {
        "enabled": True,
        "relevant_orders_queried": int(shipping_meta.get("relevant_orders_queried") or 0),
        "orders_enriched": int(shipping_meta.get("orders_enriched") or 0),
        "high_delay_risk": int(shipping_meta.get("high_delay_risk") or 0),
        "hard_state": int(shipping_meta.get("hard_state") or 0),
        "manual_review": int(shipping_meta.get("manual_review") or 0),
        "shipping_in_risk": int(shipping_meta.get("shipping_in_risk") or 0),
    }

    for action in actions:
        evidence = action.evidence if isinstance(action.evidence, dict) else {}
        evidence[SHIPPING_SUMMARY_KEY] = summary
        action.evidence = evidence
    return actions


def _get_latest_batch_ref(conn) -> dict[str, Any] | None:
    """Devuelve el último batch real de recompute.

    Ignora propuestas del copiloto (`copilot-proposal`) si existe al menos un
    batch generado por `/ops/recompute`.
    """
    last = conn.execute(text(
        'SELECT "computeBatchId", "trafficMultiplier" FROM "Action" '
        'WHERE "computeBatchId" LIKE \'batch_%\' '
        'ORDER BY "createdAt" DESC LIMIT 1'
    )).mappings().first()
    if last:
        return last
    return conn.execute(text(
        'SELECT "computeBatchId", "trafficMultiplier" FROM "Action" '
        'ORDER BY "createdAt" DESC LIMIT 1'
    )).mappings().first()


def _decode_evidence(raw: Any) -> dict[str, Any]:
    if isinstance(raw, dict):
        return raw
    if not raw:
        return {}
    return json.loads(raw)


def _snapshot_shipping_from_latest_batch() -> dict[str, int] | None:
    """Reconstruye KPIs de shipping desde DB cuando la cache en memoria está vacía."""
    with engine().connect() as conn:
        last = _get_latest_batch_ref(conn)
        if not last:
            return None
        rows = conn.execute(text(
            'SELECT evidence FROM "Action" WHERE "computeBatchId" = :b'
        ), {"b": last["computeBatchId"]}).mappings().all()

    summary: dict[str, Any] | None = None
    derived_enriched = 0
    derived_in_risk = 0

    for row in rows:
        evidence = _decode_evidence(row["evidence"])
        if not summary:
            maybe = evidence.get(SHIPPING_SUMMARY_KEY)
            if isinstance(maybe, dict):
                summary = maybe

        has_shipping = (
            "shipping_status" in evidence
            or "delay_risk" in evidence
            or "requires_manual_review" in evidence
        )
        if has_shipping:
            derived_enriched += 1
            if (
                (evidence.get("delay_risk") or 0) >= 0.6
                or evidence.get("shipping_status") in {"lost", "exception", "returned_to_sender"}
                or evidence.get("requires_manual_review")
            ):
                derived_in_risk += 1

    if summary:
        return {
            "shipping_enriched": int(summary.get("orders_enriched") or summary.get("relevant_orders_queried") or 0),
            "shipping_in_risk": int(summary.get("shipping_in_risk") or 0),
        }
    if derived_enriched:
        return {
            "shipping_enriched": derived_enriched,
            "shipping_in_risk": derived_in_risk,
        }
    return None


# ──────────────────────────────────────────────────────────────────
# 4 · Persistencia + Recompute
# ──────────────────────────────────────────────────────────────────
def _persist_actions(actions: list[Action], batch_id: str, traffic_multiplier: float) -> None:
    if not actions:
        return
    ins = text("""
        INSERT INTO "Action" (
            id, "computeBatchId", rank, "actionType", "targetId", "targetKind",
            title, reason, "expectedImpact", confidence, owner, "automationPossible",
            vertical, "draftChannel", "draftSubject", "draftBody",
            evidence, status, "trafficMultiplier", "createdAt"
        ) VALUES (
            :id, :batch, :rank, :atype, :tid, :tkind,
            :title, :reason, :impact, :conf, :owner, :auto,
            :vertical, :dch, :dsub, :dbody,
            CAST(:ev AS jsonb), 'PENDING', :tm, NOW()
        )
    """)
    with engine().begin() as conn:
        for a in actions:
            action_id = str(uuid.uuid4()).replace("-", "")[:25]
            a.id = action_id  # <-- guarda el id en la action para que el cliente lo reciba
            conn.execute(ins, {
                "id": action_id,
                "batch": batch_id,
                "rank": a.rank,
                "atype": a.action_type,
                "tid": a.target_id,
                "tkind": a.target_kind,
                "title": a.title,
                "reason": a.reason,
                "impact": a.expected_impact,
                "conf": a.confidence,
                "owner": a.owner,
                "auto": a.automation_possible,
                "vertical": a.vertical,
                "dch": a.draft_channel,
                "dsub": a.draft_subject,
                "dbody": a.draft_body,
                "ev": json.dumps(a.evidence, ensure_ascii=False, default=str),
                "tm": traffic_multiplier,
            })

def recompute(traffic_multiplier: float = 1.0, with_drafts: bool = True,
              enrich_shipping: bool = True) -> ActionsResponse:
    """Pipeline completo: signals → enrichment shipping → reasoner → drafts → persist.

    Las acciones PENDING de batches anteriores se marcan automáticamente
    como SUPERSEDED para que solo el último batch quede activo.
    """
    from .shipping import select_relevant_orders, enrich_orders, shipping_kpis

    t_total = time.perf_counter()
    candidates = compute_candidates(traffic_multiplier)

    # Enrichment con la Shipping API
    shipping_meta: dict[str, Any] = {"enabled": False, "orders_enriched": 0}
    if enrich_shipping and settings.shipping_api_url and settings.shipping_candidate_id:
        t_ship = time.perf_counter()
        relevant = select_relevant_orders()
        shipping_data = enrich_orders(relevant)
        if shipping_data:
            covered = {c.evidence.get("order_id") for c in candidates
                       if isinstance(c.evidence, dict) and c.evidence.get("order_id")}
            new_cands = _signals_from_shipping(shipping_data, covered)
            candidates = _enrich_candidates(candidates, shipping_data)
            candidates.extend(new_cands)
            candidates.sort(key=lambda c: c.score, reverse=True)
        shipping_meta = {
            "enabled": True,
            "relevant_orders_queried": len(relevant),
            "shipping_ms": round((time.perf_counter() - t_ship) * 1000),
            **shipping_kpis(shipping_data),
        }

    actions, llm_meta = rank_with_llm(candidates, traffic_multiplier)
    if with_drafts:
        actions = precompute_drafts(actions)
    actions = _attach_batch_shipping_summary(actions, shipping_meta)

    # Marca los batches anteriores como superseded
    with engine().begin() as conn:
        conn.execute(text(
            'UPDATE "Action" SET status = \'DISMISSED\', '
            '"dismissedReason" = \'superseded\', "executedAt" = NOW() '
            'WHERE status = \'PENDING\''
        ))

    batch_id = "batch_" + uuid.uuid4().hex[:12]
    _persist_actions(actions, batch_id, traffic_multiplier)

    meta = {
        **llm_meta,
        "candidates_total": len(candidates),
        "by_signal": {},
        "total_ms": round((time.perf_counter() - t_total) * 1000),
        "drafts_generated": sum(1 for a in actions if a.draft_body),
        "shipping": shipping_meta,
    }
    for c in candidates:
        meta["by_signal"][c.signal] = meta["by_signal"].get(c.signal, 0) + 1

    return ActionsResponse(
        compute_batch_id=batch_id,
        traffic_multiplier=traffic_multiplier,
        actions=actions,
        meta=meta,
    )


def get_latest_actions() -> ActionsResponse | None:
    """Devuelve el último batch persistido, sin recomputar."""
    with engine().connect() as conn:
        last = _get_latest_batch_ref(conn)
        if not last:
            return None
        rows = conn.execute(text(
            'SELECT * FROM "Action" WHERE "computeBatchId" = :b AND status = \'PENDING\' '
            'ORDER BY rank'
        ), {"b": last["computeBatchId"]}).mappings().all()
    actions = [Action(
        id=r["id"],
        rank=r["rank"],
        action_type=r["actionType"],
        target_id=r["targetId"],
        target_kind=r["targetKind"],
        title=r["title"],
        reason=r["reason"],
        expected_impact=r["expectedImpact"],
        confidence=float(r["confidence"]),
        owner=r["owner"],
        automation_possible=bool(r["automationPossible"]),
        vertical=r["vertical"],
        evidence=_decode_evidence(r["evidence"]),
        draft_channel=r["draftChannel"],
        draft_subject=r["draftSubject"],
        draft_body=r["draftBody"],
    ) for r in rows]

    shipping_meta = None
    for action in actions:
        maybe = action.evidence.get(SHIPPING_SUMMARY_KEY) if isinstance(action.evidence, dict) else None
        if isinstance(maybe, dict):
            shipping_meta = maybe
            break

    return ActionsResponse(
        compute_batch_id=last["computeBatchId"],
        traffic_multiplier=float(last["trafficMultiplier"]),
        actions=actions,
        meta={"cached": True, "actions_in_db": len(actions), "shipping": shipping_meta},
    )


def execute_action(action_id: str, decided_by: str, edited_body: str | None = None) -> dict[str, Any]:
    """Marca una acción como ejecutada, opcionalmente con cuerpo editado."""
    with engine().begin() as conn:
        upd = conn.execute(text("""
            UPDATE "Action" SET
                status = 'EXECUTED',
                "executedAt" = NOW(),
                "executedBy" = :by,
                "draftBody" = COALESCE(:body, "draftBody")
            WHERE id = :id AND status = 'PENDING'
            RETURNING id, "actionType", "targetId", "draftChannel"
        """), {"id": action_id, "by": decided_by, "body": edited_body}).mappings().first()
    if not upd:
        return {"ok": False, "error": "action not found or already processed"}

    # Side effects: si la acción es pause_campaign, marcar en Campaign
    if upd["actionType"] == "pause_campaign":
        with engine().begin() as conn:
            conn.execute(text("""
                UPDATE "Campaign" SET "pausedByOps" = true, "pausedAt" = NOW(),
                    "pausedReason" = 'OpsTower auto-pause' WHERE id = :cid
            """), {"cid": upd["targetId"]})

    return {"ok": True, "action_id": action_id, "executed_by": decided_by}


def get_bulk_clusters() -> list[dict[str, Any]]:
    """Devuelve clusters de tickets con la misma queja (count >= 2).
    Cada cluster propone un mensaje masivo que cubre N clientes con UNA decisión humana.

    No tiene relación con el TOP 10 — es complementario, vive en su propia sección.
    """
    sql = text("""
        SELECT t.message,
               COUNT(*)::int AS n,
               ARRAY_AGG(t.id ORDER BY t."createdAt" DESC) AS ticket_ids,
               ARRAY_AGG(t."customerId" ORDER BY t."createdAt" DESC) AS customer_ids,
               ARRAY_AGG(t."orderId" ORDER BY t."createdAt" DESC) AS order_ids,
               ARRAY_AGG(DISTINCT t.channel) AS channels,
               BOOL_OR(c."isVip") AS includes_vip,
               COUNT(*) FILTER (WHERE c."isVip" = true)::int AS vip_count
        FROM "Ticket" t
        LEFT JOIN "Customer" c ON c.id = t."customerId"
        WHERE t."resolvedAt" IS NULL
        GROUP BY t.message
        HAVING COUNT(*) >= 2
        ORDER BY COUNT(*) DESC
    """)
    out = []
    with engine().connect() as conn:
        rows = conn.execute(sql).mappings().all()
    for r in rows:
        token = abs(hash(r["message"])) % (10**8)
        out.append({
            "cluster_id": f"cluster-{token}",
            "message_template": r["message"],
            "count": int(r["n"]),
            "ticket_ids": list(r["ticket_ids"]),
            "customer_ids": [c for c in r["customer_ids"] if c],
            "order_ids": [o for o in r["order_ids"] if o],
            "channels": list(r["channels"]),
            "primary_channel": list(r["channels"])[0] if r["channels"] else "email",
            "includes_vip": bool(r["includes_vip"]),
            "vip_count": int(r["vip_count"] or 0),
        })
    return out


def generate_bulk_draft(cluster_id: str) -> dict[str, Any]:
    """Genera un draft único para un cluster (mensaje masivo)."""
    clusters = get_bulk_clusters()
    cluster = next((c for c in clusters if c["cluster_id"] == cluster_id), None)
    if not cluster:
        return {"ok": False, "error": "cluster not found"}

    primary_ch = cluster["primary_channel"].lower()
    is_ig = primary_ch == "instagram_dm"

    fake_action = Action(
        rank=0, action_type="proactive_comms",
        target_id=cluster_id, target_kind="pattern",
        title=f"Mensaje masivo · {cluster['count']} clientes",
        reason="", expected_impact="", confidence=0.0,
        owner="customer-care", automation_possible=True, vertical="customers",
        evidence={
            "channel": primary_ch,
            "message_template": cluster["message_template"],
            "count": cluster["count"],
            "includes_vip": cluster["includes_vip"],
            "is_bulk": True,
        },
    )
    draft = _draft_one(fake_action)
    return {
        "ok": True,
        "cluster_id": cluster_id,
        "count": cluster["count"],
        "channel": draft.get("channel"),
        "subject": draft.get("subject"),
        "body": draft.get("body"),
        "recipients": cluster["customer_ids"],
        "ticket_ids": cluster["ticket_ids"],
    }


def send_bulk(cluster_id: str, body: str | None = None, decided_by: str = "humano") -> dict[str, Any]:
    """Marca todos los tickets del cluster como resueltos (simulado).
    Persiste resolvedAt + resolvedBy. Devuelve cuántos marcó."""
    clusters = get_bulk_clusters()
    cluster = next((c for c in clusters if c["cluster_id"] == cluster_id), None)
    if not cluster:
        return {"ok": False, "error": "cluster not found"}
    with engine().begin() as conn:
        upd = conn.execute(text(
            'UPDATE "Ticket" SET "resolvedAt" = NOW(), "resolvedBy" = :by '
            'WHERE id = ANY(:ids) AND "resolvedAt" IS NULL'
        ), {"by": decided_by, "ids": cluster["ticket_ids"]})
    return {
        "ok": True,
        "cluster_id": cluster_id,
        "resolved": upd.rowcount,
        "body_used": body,
    }


def get_kpis() -> dict[str, Any]:
    """KPIs en vivo para la pantalla — consultas directas, sin LLM.
    Incluye conteo de envíos en riesgo si hay datos cacheados."""
    from .shipping import _cache as shipping_cache, HARD_STATES

    sql = text("""
        WITH active_orders AS (
            SELECT count(*)::int AS total,
                   count(*) FILTER (WHERE "orderStatus" IN ('paid', 'processing'))::int AS active
            FROM "Order"
        ),
        skus_at_risk AS (
            SELECT count(*)::int AS n FROM "Inventory" WHERE "availableUnits" < 10
        ),
        open_tickets AS (
            SELECT count(*)::int AS total,
                   count(*) FILTER (WHERE urgency IN ('urgent', 'high'))::int AS urgent
            FROM "Ticket" WHERE "resolvedAt" IS NULL
        ),
        budget_at_risk AS (
            SELECT COALESCE(SUM(c."budgetSpent"), 0)::float AS budget
            FROM "Campaign" c
            JOIN "Inventory" i ON i.sku = c."targetSku"
            WHERE c.status = 'active' AND c."pausedByOps" = false AND i."availableUnits" < 10
        ),
        vip_at_risk AS (
            SELECT count(DISTINCT c.id)::int AS n
            FROM "Customer" c JOIN "Ticket" t ON t."customerId" = c.id
            WHERE c."isVip" = true AND t."resolvedAt" IS NULL
        )
        SELECT
          (SELECT total FROM active_orders) AS orders_total,
          (SELECT active FROM active_orders) AS orders_active,
          (SELECT n FROM skus_at_risk) AS skus_at_risk,
          (SELECT total FROM open_tickets) AS tickets_open,
          (SELECT urgent FROM open_tickets) AS tickets_urgent,
          (SELECT budget FROM budget_at_risk) AS budget_at_risk,
          (SELECT n FROM vip_at_risk) AS vips_at_risk
    """)
    with engine().connect() as conn:
        row = conn.execute(sql).mappings().first()

    # Shipping KPIs derivados del cache
    shipping_in_risk = sum(
        1
        for d in shipping_cache.values()
        if (d.get("delay_risk") or 0) >= 0.6
        or d.get("shipping_status") in HARD_STATES
        or d.get("requires_manual_review")
    )
    shipping_enriched = len(shipping_cache)

    if shipping_enriched == 0:
        snapshot = _snapshot_shipping_from_latest_batch()
        if snapshot:
            shipping_enriched = int(snapshot["shipping_enriched"])
            shipping_in_risk = int(snapshot["shipping_in_risk"])

    return {
        "orders_total": int(row["orders_total"] or 0),
        "orders_active": int(row["orders_active"] or 0),
        "skus_at_risk": int(row["skus_at_risk"] or 0),
        "tickets_open": int(row["tickets_open"] or 0),
        "tickets_urgent": int(row["tickets_urgent"] or 0),
        "budget_at_risk_eur": round(float(row["budget_at_risk"] or 0), 2),
        "vips_at_risk": int(row["vips_at_risk"] or 0),
        "shipping_enriched": shipping_enriched,
        "shipping_in_risk": shipping_in_risk,
    }


def dismiss_action(action_id: str, decided_by: str, reason: str | None = None) -> dict[str, Any]:
    with engine().begin() as conn:
        upd = conn.execute(text("""
            UPDATE "Action" SET status = 'DISMISSED', "executedAt" = NOW(),
                "executedBy" = :by, "dismissedReason" = :reason
            WHERE id = :id AND status = 'PENDING'
            RETURNING id
        """), {"id": action_id, "by": decided_by, "reason": reason}).mappings().first()
    return {"ok": bool(upd), "action_id": action_id}
