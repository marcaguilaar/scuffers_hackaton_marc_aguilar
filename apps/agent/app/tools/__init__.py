"""Los 5 tools del agente. Cada tool:
- Es un módulo con clases Pydantic Input/Output y una función async `run(input)`.
- Output siempre incluye `requiere_aprobacion_humana: bool`.
- Se expone individualmente vía POST /tools/{nombre}.
- También se invoca como nodo del grafo en graph.py.
"""
from . import (
    triage_incidencia,
    responder_con_contexto_pedido,
    priorizar_influencer,
    detectar_patron_incidencias,
    responder_resena,
)

REGISTRY = {
    "triage_incidencia": triage_incidencia,
    "responder_con_contexto_pedido": responder_con_contexto_pedido,
    "priorizar_influencer": priorizar_influencer,
    "detectar_patron_incidencias": detectar_patron_incidencias,
    "responder_resena": responder_resena,
}
