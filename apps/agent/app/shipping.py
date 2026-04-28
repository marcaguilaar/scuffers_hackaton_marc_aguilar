"""
Cliente de la Shipping Status API — cambio del reto.

Selecciona pedidos relevantes (no consulta los 180 — sería desperdicio),
llama a la API en paralelo con concurrencia limitada, cachea resultados,
y produce señales nuevas + enriquecimiento de candidatos existentes.

API:
  GET {SHIPPING_API_URL}/{order_id}
  Header: X-Candidate-Id: SCF-2026-XXXX
  Response: {order_id, shipping_status, estimated_delivery_date,
             delay_risk, delay_reason, delivery_attempts,
             requires_manual_review}

Robustez:
  - Timeout corto (4s) — la API no debe tirar abajo el recompute.
  - Cache en memoria por order_id durante la vida del proceso.
  - Validación de payload — campos faltantes → ignorados sin romper.
  - Concurrencia configurable (default 5).
"""
from __future__ import annotations

import asyncio
import time
from typing import Any, Iterable

import httpx
from sqlalchemy import text

from .db import engine
from .settings import settings


# Estados que disparan acción inmediata sin importar el delay_risk
HARD_STATES = {"lost", "exception", "returned_to_sender"}
DELAYED_STATES = {"delayed"}
DELIVERED_STATES = {"delivered"}

# Cache global del proceso
_cache: dict[str, dict[str, Any]] = {}


def select_relevant_orders() -> list[str]:
    """Devuelve la lista de order_ids que merece consultar.
    Criterios (cualquiera basta):
      - Cliente VIP / at-risk con pedido activo
      - Pedido referenciado por algún ticket abierto
      - shippingMethod = express
      - Pedido con un SKU en rotura (availableUnits < 10)
      - Top 30 por orderValue
    Limitamos a un máximo razonable para no abusar de la API.
    """
    sql = text("""
        WITH from_vip_or_atrisk AS (
            SELECT o.id FROM "Order" o
            JOIN "Customer" c ON c.id = o."customerId"
            WHERE o."orderStatus" IN ('paid', 'processing')
              AND (c."isVip" = true OR c."customerSegment" = 'at_risk_customer')
        ),
        from_tickets AS (
            SELECT DISTINCT "orderId" AS id FROM "Ticket"
            WHERE "resolvedAt" IS NULL AND "orderId" IS NOT NULL
        ),
        from_express AS (
            SELECT id FROM "Order"
            WHERE "shippingMethod" = 'express'
              AND "orderStatus" IN ('paid', 'processing')
        ),
        from_low_stock_sku AS (
            SELECT DISTINCT oi."orderId" AS id
            FROM "OrderItem" oi
            JOIN "Inventory" i ON i.sku = oi.sku
            JOIN "Order" o ON o.id = oi."orderId"
            WHERE i."availableUnits" < 10
              AND o."orderStatus" IN ('paid', 'processing')
        ),
        from_top_value AS (
            SELECT id FROM "Order"
            WHERE "orderStatus" IN ('paid', 'processing')
            ORDER BY "orderValue" DESC NULLS LAST LIMIT 30
        )
        SELECT DISTINCT id FROM (
            SELECT id FROM from_vip_or_atrisk
            UNION SELECT id FROM from_tickets
            UNION SELECT id FROM from_express
            UNION SELECT id FROM from_low_stock_sku
            UNION SELECT id FROM from_top_value
        ) AS combined
        WHERE id IS NOT NULL
        LIMIT 60
    """)
    with engine().connect() as conn:
        rows = conn.execute(sql).mappings().all()
    return [r["id"] for r in rows if r["id"]]


async def _fetch_one(client: httpx.AsyncClient, order_id: str) -> tuple[str, dict[str, Any] | None]:
    """Llama a la API para un order_id. Devuelve (order_id, data o None)."""
    if order_id in _cache:
        return order_id, _cache[order_id]
    try:
        r = await client.get(
            f"{settings.shipping_api_url}/{order_id}",
            headers={"X-Candidate-Id": settings.shipping_candidate_id},
            timeout=settings.shipping_timeout_s,
        )
        if r.status_code != 200:
            return order_id, None
        data = r.json()
        # Validamos campos mínimos
        if not isinstance(data, dict) or "shipping_status" not in data:
            return order_id, None
        _cache[order_id] = data
        return order_id, data
    except (httpx.TimeoutException, httpx.RequestError, ValueError):
        return order_id, None
    except Exception:
        return order_id, None


async def _fetch_many_async(order_ids: list[str]) -> dict[str, dict[str, Any]]:
    if not order_ids:
        return {}
    sem = asyncio.Semaphore(settings.shipping_concurrency)

    async def with_sem(client: httpx.AsyncClient, oid: str):
        async with sem:
            return await _fetch_one(client, oid)

    async with httpx.AsyncClient() as client:
        results = await asyncio.gather(*[with_sem(client, oid) for oid in order_ids])
    return {oid: data for oid, data in results if data is not None}


def fetch_many(order_ids: Iterable[str]) -> dict[str, dict[str, Any]]:
    """Versión sync que internamente usa asyncio para paralelismo limitado."""
    ids = list(set(order_ids))
    if not ids or not settings.shipping_api_url or not settings.shipping_candidate_id:
        return {}
    try:
        loop = asyncio.get_event_loop()
        if loop.is_running():
            # Ya estamos dentro de un loop (FastAPI async context) — este caller es sync
            # Creamos un loop nuevo en thread aparte
            import concurrent.futures
            with concurrent.futures.ThreadPoolExecutor() as pool:
                return pool.submit(asyncio.run, _fetch_many_async(ids)).result()
        return asyncio.run(_fetch_many_async(ids))
    except RuntimeError:
        return asyncio.run(_fetch_many_async(ids))


def enrich_orders(order_ids: Iterable[str]) -> dict[str, dict[str, Any]]:
    """Punto de entrada: dado un set de order_ids, devuelve el shipping data
    indexado por order_id. Cachea entre calls del mismo proceso."""
    return fetch_many(order_ids)


def shipping_kpis(shipping_data: dict[str, dict[str, Any]]) -> dict[str, Any]:
    """KPIs derivados de la cosecha shipping para mostrar en la UI."""
    if not shipping_data:
        return {
            "orders_enriched": 0,
            "high_delay_risk": 0,
            "hard_state": 0,
            "manual_review": 0,
            "shipping_in_risk": 0,
        }
    high = sum(1 for d in shipping_data.values() if (d.get("delay_risk") or 0) >= 0.6)
    hard = sum(1 for d in shipping_data.values() if d.get("shipping_status") in HARD_STATES)
    manual = sum(1 for d in shipping_data.values() if d.get("requires_manual_review"))
    in_risk = sum(
        1
        for d in shipping_data.values()
        if (d.get("delay_risk") or 0) >= 0.6
        or d.get("shipping_status") in HARD_STATES
        or d.get("requires_manual_review")
    )
    return {
        "orders_enriched": len(shipping_data),
        "high_delay_risk": high,
        "hard_state": hard,
        "manual_review": manual,
        "shipping_in_risk": in_risk,
    }
