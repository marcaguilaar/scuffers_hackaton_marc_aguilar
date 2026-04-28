"""
Copiloto de operaciones — agente ReAct con Gemini function calling nativo.

Patrón:
  user message → LLM → ¿tool_call? → ejecutar → observación → LLM → … → respuesta final

Sin LangGraph: el SDK de google-genai trae function calling, montamos el loop
ReAct a mano (más rápido y menos dependencias).

Tools = funciones SQL/HTTP simples reusando ops_tower y shipping.
"""
from __future__ import annotations

import json
import time
from typing import Any

from google.genai import types as gtypes
from sqlalchemy import text

from .db import engine
from .ops_tower import gemini, get_kpis, get_latest_actions, get_bulk_clusters
from .settings import settings
from .shipping import enrich_orders


# ──────────────────────────────────────────────────────────────────
# Tool implementations
# ──────────────────────────────────────────────────────────────────
def t_get_status_overview(**_) -> dict[str, Any]:
    kpis = get_kpis()
    actions = get_latest_actions()
    by_vertical = {"campaigns": 0, "customers": 0, "operations": 0}
    if actions:
        for a in actions.actions:
            by_vertical[a.vertical] = by_vertical.get(a.vertical, 0) + 1
    return {
        "kpis": kpis,
        "actions_pending_by_vertical": by_vertical,
        "actions_total": len(actions.actions) if actions else 0,
    }


def t_get_top_actions(vertical: str | None = None, limit: int = 5, **_) -> dict[str, Any]:
    actions = get_latest_actions()
    if not actions:
        return {"actions": []}
    items = actions.actions
    if vertical:
        items = [a for a in items if a.vertical == vertical]
    return {
        "actions": [
            {
                "rank": a.rank,
                "type": a.action_type,
                "target": a.target_id,
                "title": a.title,
                "reason": a.reason,
                "owner": a.owner,
                "vertical": a.vertical,
                "confidence": round(a.confidence, 2),
            }
            for a in items[:limit]
        ]
    }


def t_lookup_customer(customer_id: str, **_) -> dict[str, Any]:
    sql = text("""
        SELECT c.id, c."customerSegment" AS segment, c."customerLifetimeValue" AS ltv,
               c."customerOrdersCount" AS orders_count, c."customerReturnsCount" AS returns,
               c."isVip", c."preferredCity" AS city,
               (SELECT count(*) FROM "Ticket" t WHERE t."customerId" = c.id AND t."resolvedAt" IS NULL) AS open_tickets
        FROM "Customer" c WHERE c.id = :id
    """)
    with engine().connect() as conn:
        row = conn.execute(sql, {"id": customer_id}).mappings().first()
        if not row:
            return {"found": False, "customer_id": customer_id}
        recent_orders = conn.execute(text("""
            SELECT id, "orderStatus", "orderValue", "shippingMethod", "createdAt"
            FROM "Order" WHERE "customerId" = :id ORDER BY "createdAt" DESC LIMIT 5
        """), {"id": customer_id}).mappings().all()
        recent_tickets = conn.execute(text("""
            SELECT id, channel, urgency, sentiment, message, "createdAt"
            FROM "Ticket" WHERE "customerId" = :id AND "resolvedAt" IS NULL
            ORDER BY "createdAt" DESC LIMIT 5
        """), {"id": customer_id}).mappings().all()
    return {
        "found": True,
        "customer_id": row["id"],
        "segment": row["segment"],
        "is_vip": bool(row["isVip"]),
        "ltv_eur": float(row["ltv"] or 0),
        "orders_count": int(row["orders_count"] or 0),
        "returns_count": int(row["returns"] or 0),
        "city": row["city"],
        "open_tickets_count": int(row["open_tickets"] or 0),
        "recent_orders": [
            {"id": r["id"], "status": r["orderStatus"], "value_eur": float(r["orderValue"] or 0),
             "shipping_method": r["shippingMethod"], "created_at": str(r["createdAt"])}
            for r in recent_orders
        ],
        "recent_tickets": [
            {"id": r["id"], "channel": r["channel"], "urgency": r["urgency"],
             "sentiment": r["sentiment"], "message": r["message"], "created_at": str(r["createdAt"])}
            for r in recent_tickets
        ],
    }


def t_lookup_order(order_id: str, **_) -> dict[str, Any]:
    sql = text("""
        SELECT o.id, o."customerId", o."orderStatus" AS status, o."orderValue" AS value,
               o."shippingCity" AS city, o."shippingMethod" AS method, o."campaignSource" AS campaign,
               c."isVip", c."customerSegment" AS segment, c."customerLifetimeValue" AS ltv
        FROM "Order" o LEFT JOIN "Customer" c ON c.id = o."customerId" WHERE o.id = :id
    """)
    with engine().connect() as conn:
        row = conn.execute(sql, {"id": order_id}).mappings().first()
        if not row:
            return {"found": False, "order_id": order_id}
        items = conn.execute(text("""
            SELECT sku, "productName", size, quantity, "unitPrice"
            FROM "OrderItem" WHERE "orderId" = :id
        """), {"id": order_id}).mappings().all()
    # Shipping API enrichment
    ship_data = enrich_orders([order_id]).get(order_id)
    return {
        "found": True,
        "order_id": row["id"],
        "customer_id": row["customerId"],
        "is_vip": bool(row["isVip"]) if row["isVip"] is not None else False,
        "ltv_eur": float(row["ltv"] or 0),
        "status": row["status"],
        "value_eur": float(row["value"] or 0),
        "shipping_city": row["city"],
        "shipping_method": row["method"],
        "campaign_source": row["campaign"],
        "items": [{"sku": r["sku"], "product": r["productName"], "size": r["size"],
                   "qty": r["quantity"], "price_eur": float(r["unitPrice"] or 0)} for r in items],
        "shipping_api": ship_data or {"available": False, "reason": "API no devolvió datos o no se consultó"},
    }


def t_lookup_ticket(ticket_id: str, **_) -> dict[str, Any]:
    sql = text("""
        SELECT t.id, t."orderId", t."customerId", t.channel, t.urgency, t.sentiment,
               t.message, t."createdAt", t."resolvedAt",
               c."isVip", c."customerLifetimeValue" AS ltv
        FROM "Ticket" t LEFT JOIN "Customer" c ON c.id = t."customerId" WHERE t.id = :id
    """)
    with engine().connect() as conn:
        row = conn.execute(sql, {"id": ticket_id}).mappings().first()
    if not row:
        return {"found": False, "ticket_id": ticket_id}
    return {
        "found": True,
        "ticket_id": row["id"],
        "order_id": row["orderId"],
        "customer_id": row["customerId"],
        "is_vip": bool(row["isVip"]) if row["isVip"] is not None else False,
        "ltv_eur": float(row["ltv"] or 0),
        "channel": row["channel"],
        "urgency": row["urgency"],
        "sentiment": row["sentiment"],
        "message": row["message"],
        "created_at": str(row["createdAt"]),
        "resolved": row["resolvedAt"] is not None,
    }


def t_lookup_sku(sku: str, **_) -> dict[str, Any]:
    with engine().connect() as conn:
        inv = conn.execute(text("""
            SELECT * FROM "Inventory" WHERE sku = :sku
        """), {"sku": sku}).mappings().first()
        if not inv:
            return {"found": False, "sku": sku}
        camp = conn.execute(text("""
            SELECT id, "campaignSource", status, "campaignIntensity", "budgetSpent", "targetCity"
            FROM "Campaign" WHERE "targetSku" = :sku
        """), {"sku": sku}).mappings().all()
    return {
        "found": True,
        "sku": inv["sku"],
        "product_name": inv["productName"],
        "size": inv["size"],
        "available_units": int(inv["availableUnits"] or 0),
        "reserved_units": int(inv["reservedUnits"] or 0),
        "incoming_units": int(inv["incomingUnits"] or 0),
        "incoming_eta": str(inv["incomingEta"]) if inv["incomingEta"] else None,
        "sell_through_per_hour": float(inv["sellThroughRateLastHour"] or 0),
        "page_views_last_hour": int(inv["pageViewsLastHour"] or 0),
        "conversion_rate_last_hour": float(inv["conversionRateLastHour"] or 0),
        "campaigns": [
            {"id": c["id"], "source": c["campaignSource"], "status": c["status"],
             "intensity": c["campaignIntensity"], "budget_spent_eur": float(c["budgetSpent"] or 0),
             "city": c["targetCity"]}
            for c in camp
        ],
    }


def t_find_bulk_clusters(**_) -> dict[str, Any]:
    return {"clusters": get_bulk_clusters()}


def t_find_orders_at_risk(**_) -> dict[str, Any]:
    """Pedidos con problemas detectables — combina shipping + stock + ticket."""
    sql = text("""
        SELECT o.id, o."customerId", o."orderValue", o."shippingMethod", o."shippingCity",
               c."isVip", c."customerLifetimeValue" AS ltv,
               (SELECT count(*) FROM "Ticket" t WHERE t."orderId" = o.id AND t."resolvedAt" IS NULL) AS open_tickets,
               (SELECT MIN(i."availableUnits") FROM "OrderItem" oi
                LEFT JOIN "Inventory" i ON i.sku = oi.sku WHERE oi."orderId" = o.id) AS min_stock
        FROM "Order" o JOIN "Customer" c ON c.id = o."customerId"
        WHERE o."orderStatus" IN ('paid', 'processing')
          AND (c."isVip" = true OR o."shippingMethod" = 'express'
               OR EXISTS (SELECT 1 FROM "Ticket" t WHERE t."orderId" = o.id AND t."resolvedAt" IS NULL))
        ORDER BY c."isVip" DESC, o."orderValue" DESC NULLS LAST
        LIMIT 20
    """)
    with engine().connect() as conn:
        rows = conn.execute(sql).mappings().all()
    return {
        "orders": [
            {"id": r["id"], "customer": r["customerId"], "value_eur": float(r["orderValue"] or 0),
             "is_vip": bool(r["isVip"]), "shipping_method": r["shippingMethod"],
             "city": r["shippingCity"], "open_tickets": int(r["open_tickets"] or 0),
             "min_stock": int(r["min_stock"]) if r["min_stock"] is not None else None}
            for r in rows
        ]
    }


def t_propose_action(action_type: str, target_id: str, reason: str, owner: str = "operations", **_) -> dict[str, Any]:
    """Propone una acción nueva. NO la ejecuta — solo la añade al backlog para revisión."""
    sql = text("""
        INSERT INTO "Action" (id, "computeBatchId", rank, "actionType", "targetId", "targetKind",
                              title, reason, "expectedImpact", confidence, owner, "automationPossible",
                              vertical, status, "trafficMultiplier", "createdAt")
        VALUES (gen_random_uuid()::text, 'copilot-proposal', 999, :atype, :tid, 'unknown',
                :title, :reason, 'Propuesto por copiloto', 0.5, :owner, false,
                :vertical, 'PENDING', 1.0, NOW())
        RETURNING id
    """)
    vertical = ("campaigns" if "campaign" in action_type or "redirect" in action_type
                else "customers" if "contact" in action_type or "ticket" in action_type
                else "operations")
    with engine().begin() as conn:
        try:
            row = conn.execute(sql, {
                "atype": action_type, "tid": target_id,
                "title": f"[Copiloto] {action_type} sobre {target_id}",
                "reason": reason, "owner": owner, "vertical": vertical,
            }).mappings().first()
            return {"ok": True, "proposal_id": row["id"], "note": "Propuesta añadida al backlog (PENDING). El humano debe aprobarla."}
        except Exception as e:
            return {"ok": False, "error": str(e)[:200]}


# Mapping name → (function, description)
TOOL_REGISTRY = {
    "get_status_overview": t_get_status_overview,
    "get_top_actions": t_get_top_actions,
    "lookup_customer": t_lookup_customer,
    "lookup_order": t_lookup_order,
    "lookup_ticket": t_lookup_ticket,
    "lookup_sku": t_lookup_sku,
    "find_bulk_clusters": t_find_bulk_clusters,
    "find_orders_at_risk": t_find_orders_at_risk,
    "propose_action": t_propose_action,
}


# ──────────────────────────────────────────────────────────────────
# Function declarations para Gemini
# ──────────────────────────────────────────────────────────────────
def _str(desc: str) -> gtypes.Schema:
    return gtypes.Schema(type="STRING", description=desc)


GEMINI_TOOLS = [gtypes.Tool(function_declarations=[
    gtypes.FunctionDeclaration(
        name="get_status_overview",
        description="KPIs globales del lanzamiento: pedidos activos, SKUs en rotura, tickets abiertos, budget en riesgo, envíos en riesgo. Llamar primero ante preguntas generales sobre el estado.",
        parameters=gtypes.Schema(type="OBJECT", properties={}),
    ),
    gtypes.FunctionDeclaration(
        name="get_top_actions",
        description="Las acciones priorizadas (TOP 10). Filtrable por vertical: 'campaigns', 'customers', 'operations'. Si no se filtra, devuelve mezcla.",
        parameters=gtypes.Schema(
            type="OBJECT",
            properties={
                "vertical": _str("opcional: campaigns | customers | operations"),
                "limit": gtypes.Schema(type="INTEGER", description="cuántas devolver, default 5"),
            },
        ),
    ),
    gtypes.FunctionDeclaration(
        name="lookup_customer",
        description="Info detallada de un cliente: segment, LTV, VIP, pedidos recientes, tickets abiertos. Usar cuando el usuario menciona un customer_id (CUS-XXXX).",
        parameters=gtypes.Schema(
            type="OBJECT",
            properties={"customer_id": _str("ej. CUS-2033")},
            required=["customer_id"],
        ),
    ),
    gtypes.FunctionDeclaration(
        name="lookup_order",
        description="Info de un pedido + items + estado de envío vía Shipping API (shipping_status, delay_risk, ETA). Usar cuando se menciona ORD-XXXX.",
        parameters=gtypes.Schema(
            type="OBJECT",
            properties={"order_id": _str("ej. ORD-10460")},
            required=["order_id"],
        ),
    ),
    gtypes.FunctionDeclaration(
        name="lookup_ticket",
        description="Info de un ticket de soporte. Usar cuando se menciona TCK-XXXX.",
        parameters=gtypes.Schema(
            type="OBJECT",
            properties={"ticket_id": _str("ej. TCK-5505")},
            required=["ticket_id"],
        ),
    ),
    gtypes.FunctionDeclaration(
        name="lookup_sku",
        description="Inventario, sell-through y campañas para un SKU. Usar cuando se menciona un SKU (HOODIE-BLK-M, etc).",
        parameters=gtypes.Schema(
            type="OBJECT",
            properties={"sku": _str("ej. HOODIE-BLK-M")},
            required=["sku"],
        ),
    ),
    gtypes.FunctionDeclaration(
        name="find_bulk_clusters",
        description="Clusters de tickets con la misma queja — clientes que repiten el mismo mensaje. Útil para responder con UN mensaje masivo.",
        parameters=gtypes.Schema(type="OBJECT", properties={}),
    ),
    gtypes.FunctionDeclaration(
        name="find_orders_at_risk",
        description="Pedidos con riesgo: VIP, express, con ticket abierto, o con stock bajo. Top 20 ordenados por VIP y valor.",
        parameters=gtypes.Schema(type="OBJECT", properties={}),
    ),
    gtypes.FunctionDeclaration(
        name="propose_action",
        description="Propone una nueva acción al equipo (NO la ejecuta — solo la añade al backlog para revisión humana). Usar cuando el usuario pide explícitamente proponer algo.",
        parameters=gtypes.Schema(
            type="OBJECT",
            properties={
                "action_type": _str("pause_campaign | contact_proactive | escalate_ticket | prioritize_fulfillment | manual_review | redirect_traffic"),
                "target_id": _str("CMP-XXX, ORD-XXXXX, CUS-XXXX, TCK-XXXX"),
                "reason": _str("por qué propones esta acción, en español"),
                "owner": _str("marketing | customer-care | operations"),
            },
            required=["action_type", "target_id", "reason"],
        ),
    ),
])]


# ──────────────────────────────────────────────────────────────────
# ReAct loop
# ──────────────────────────────────────────────────────────────────
SYSTEM_PROMPT = """Eres el copiloto de operaciones de Scuffers — un compañero virtual del equipo durante un drop de alta demanda.

Tono:
- Español, directo, sin floreos. Trato de tú al usuario.
- Cita siempre NÚMEROS REALES de las observaciones — nunca inventes.
- Si no sabes algo o las tools no devuelven datos, dilo.
- Respuestas cortas: máximo 5 líneas salvo que el usuario pida detalle.

Comportamiento:
- Para preguntas generales sobre el estado, llama get_status_overview primero.
- Si el usuario menciona IDs (CUS-, ORD-, TCK-, SKU-…), consulta el lookup correspondiente ANTES de responder.
- Combina tools cuando haga falta (ej: cliente → su pedido más reciente → su shipping status).
- Si propones una acción, usa propose_action — NUNCA digas "ya he pausado X". Solo el humano decide ejecutar.

Después de las tool calls, da una respuesta final clara con los datos. No sigas llamando tools innecesariamente."""


def chat(user_message: str, history: list[dict[str, Any]] | None = None,
         max_iterations: int = 6) -> dict[str, Any]:
    """Ejecuta un turno completo del ReAct loop. Devuelve eventos + respuesta final."""
    history = history or []
    events: list[dict[str, Any]] = []
    contents: list[gtypes.Content] = []

    # Reconstruye el historial de la conversación
    for msg in history:
        role = msg.get("role")
        if role == "user":
            contents.append(gtypes.Content(role="user", parts=[gtypes.Part(text=msg["content"])]))
        elif role == "assistant":
            contents.append(gtypes.Content(role="model", parts=[gtypes.Part(text=msg["content"])]))

    # El nuevo mensaje del usuario
    contents.append(gtypes.Content(role="user", parts=[gtypes.Part(text=user_message)]))

    final_text = ""
    total_input = 0
    total_output = 0

    for iteration in range(max_iterations):
        t0 = time.perf_counter()
        response = gemini().models.generate_content(
            model=settings.vertex_model_reasoner,
            contents=contents,
            config=gtypes.GenerateContentConfig(
                system_instruction=SYSTEM_PROMPT,
                tools=GEMINI_TOOLS,
                temperature=0.3,
                thinking_config=gtypes.ThinkingConfig(thinking_budget=0),
            ),
        )
        latency_ms = round((time.perf_counter() - t0) * 1000)

        usage = response.usage_metadata
        if usage:
            total_input += getattr(usage, "prompt_token_count", 0) or 0
            total_output += getattr(usage, "candidates_token_count", 0) or 0

        candidate = response.candidates[0] if response.candidates else None
        if not candidate or not candidate.content or not candidate.content.parts:
            break

        # Recoger function calls + texto del turno
        function_calls: list[Any] = []
        text_parts: list[str] = []
        for part in candidate.content.parts:
            if getattr(part, "function_call", None):
                function_calls.append(part.function_call)
            elif getattr(part, "text", None):
                text_parts.append(part.text)

        # Si hay tool calls, ejecutarlas y feedback al modelo
        if function_calls:
            # Conserva el turno del modelo para el contexto
            contents.append(candidate.content)
            response_parts: list[gtypes.Part] = []
            for fc in function_calls:
                tool_name = fc.name
                args = dict(fc.args) if fc.args else {}
                t_tool = time.perf_counter()
                try:
                    fn = TOOL_REGISTRY.get(tool_name)
                    if not fn:
                        result = {"error": f"tool desconocido: {tool_name}"}
                    else:
                        result = fn(**args)
                except Exception as e:
                    result = {"error": str(e)[:200]}
                tool_ms = round((time.perf_counter() - t_tool) * 1000)

                events.append({
                    "type": "tool_call",
                    "tool": tool_name,
                    "args": args,
                    "result_summary": _summarize_result(tool_name, result),
                    "latency_ms": tool_ms,
                })

                response_parts.append(gtypes.Part.from_function_response(
                    name=tool_name,
                    response=result,
                ))
            contents.append(gtypes.Content(role="user", parts=response_parts))
            continue

        # Si solo hay texto, es la respuesta final
        if text_parts:
            final_text = "\n".join(text_parts).strip()
            events.append({"type": "final", "text": final_text, "latency_ms": latency_ms})
            break

        break

    return {
        "reply": final_text or "(sin respuesta)",
        "events": events,
        "iterations": iteration + 1,
        "tokens": {"input": total_input, "output": total_output},
        "model": settings.vertex_model_reasoner,
    }


def _summarize_result(tool: str, result: Any) -> str:
    """Resumen corto del resultado para mostrar en la UI."""
    if not isinstance(result, dict):
        return str(result)[:120]
    if "error" in result:
        return f"⚠ {result['error']}"
    if tool == "get_status_overview":
        k = result.get("kpis", {})
        return f"{k.get('orders_active', 0)} pedidos · {k.get('skus_at_risk', 0)} SKUs en rotura · {k.get('tickets_open', 0)} tickets"
    if tool == "get_top_actions":
        return f"{len(result.get('actions', []))} acciones"
    if tool == "lookup_customer":
        if not result.get("found"):
            return "no encontrado"
        return f"{'VIP' if result['is_vip'] else result.get('segment', '?')} · LTV {result.get('ltv_eur', 0):.0f}€ · {result.get('open_tickets_count', 0)} tickets abiertos"
    if tool == "lookup_order":
        if not result.get("found"):
            return "no encontrado"
        ship = result.get("shipping_api", {})
        ship_str = ship.get("shipping_status", "?") if ship.get("shipping_status") else "ship: —"
        return f"{result.get('status', '?')} · {result.get('value_eur', 0):.0f}€ · {ship_str}"
    if tool == "lookup_ticket":
        if not result.get("found"):
            return "no encontrado"
        return f"{result.get('urgency', '?')} · {result.get('sentiment', '?')} · {result.get('channel', '?')}"
    if tool == "lookup_sku":
        if not result.get("found"):
            return "no encontrado"
        return f"{result.get('available_units', 0)} uds · sell-through {result.get('sell_through_per_hour', 0):.2f}/h · {len(result.get('campaigns', []))} campañas"
    if tool == "find_bulk_clusters":
        return f"{len(result.get('clusters', []))} clusters detectados"
    if tool == "find_orders_at_risk":
        return f"{len(result.get('orders', []))} pedidos en riesgo"
    if tool == "propose_action":
        return result.get("note", "propuesta enviada") if result.get("ok") else f"⚠ {result.get('error', '')}"
    return json.dumps(result, ensure_ascii=False, default=str)[:100]
