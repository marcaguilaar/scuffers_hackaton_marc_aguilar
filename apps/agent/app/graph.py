"""Grafo LangGraph con flujo: planner → executor → checkpoint_hitl → fin.

- planner: usa Claude Haiku para decidir qué tool ejecutar a partir del
  mensaje del usuario, devuelve `tool_name` y `tool_input`.
- executor: invoca el tool correspondiente del REGISTRY.
- checkpoint_hitl: si el tool marcó `requiere_aprobacion_humana`, persiste
  estado en la tabla HitlCheckpoint y devuelve un `thread_id` para reanudar.
- fin: el state final lo serializa la ruta /chat.
"""
from __future__ import annotations

from typing import Any, Optional, TypedDict
from pydantic import BaseModel, Field

from langgraph.graph import StateGraph, START, END

from .checkpoint import save_pause
from .llm import claude_classify
from .tools import REGISTRY


class GraphState(TypedDict, total=False):
    message: str
    tool_name: str
    tool_input: dict[str, Any]
    tool_output: dict[str, Any]
    requires_approval: bool
    motivo: Optional[str]
    thread_id: Optional[str]


PLANNER_SYSTEM = """Eres el planificador del agente de Scuffers. Tienes 5 tools
disponibles y debes elegir EXACTAMENTE uno según el mensaje del usuario.

Tools:
1. `triage_incidencia` — clasificar mensaje de soporte (categoría, severidad).
   Input: {mensaje: string, cliente_id?: string}
2. `responder_con_contexto_pedido` — redactar respuesta usando datos del pedido.
   Input: {pedido_id: string, mensaje: string}
3. `priorizar_influencer` — rankear influencers por presupuesto.
   Input: {presupuesto: number, vertical?: string, top_n?: number}
4. `detectar_patron_incidencias` — agrupar incidencias recientes.
   Input: {ventana_dias: number}
5. `responder_resena` — generar draft de respuesta a reseña.
   Input: {resena_id: string}

Devuelve el tool_name elegido y el tool_input que extraes/infieres del mensaje.
Si el mensaje no encaja con ninguno, escoge `triage_incidencia` con
mensaje=<el mensaje original>."""


class _PlannerDecision(BaseModel):
    tool_name: str = Field(description="uno de los 5 tools")
    tool_input: dict[str, Any] = Field(default_factory=dict)


async def planner(state: GraphState) -> dict[str, Any]:
    decision, _ = await claude_classify(
        system=PLANNER_SYSTEM,
        user=state["message"],
        schema=_PlannerDecision,
    )
    if decision.tool_name not in REGISTRY:
        decision.tool_name = "triage_incidencia"
        decision.tool_input = {"mensaje": state["message"]}
    return {"tool_name": decision.tool_name, "tool_input": decision.tool_input}


async def executor(state: GraphState) -> dict[str, Any]:
    tool_mod = REGISTRY[state["tool_name"]]
    # Cada tool exporta `<X>Input` y `run`; localizamos la primera Pydantic
    # subclass que termine en "Input" para parsear el dict.
    input_cls = next(
        v for k, v in vars(tool_mod).items()
        if isinstance(v, type) and issubclass(v, BaseModel) and k.endswith("Input")
    )
    parsed = input_cls.model_validate(state.get("tool_input") or {})
    output = await tool_mod.run(parsed)
    return {
        "tool_output": output.model_dump(),
        "requires_approval": output.requiere_aprobacion_humana,
        "motivo": output.motivo,
    }


def checkpoint_hitl(state: GraphState) -> dict[str, Any]:
    if not state.get("requires_approval"):
        return {}
    thread_id = save_pause(
        tool_name=state["tool_name"],
        payload={
            "message": state.get("message"),
            "tool_name": state.get("tool_name"),
            "tool_input": state.get("tool_input"),
            "tool_output": state.get("tool_output"),
        },
        motivo=state.get("motivo"),
    )
    return {"thread_id": thread_id}


def build():
    g = StateGraph(GraphState)
    g.add_node("planner", planner)
    g.add_node("executor", executor)
    g.add_node("checkpoint_hitl", checkpoint_hitl)
    g.add_edge(START, "planner")
    g.add_edge("planner", "executor")
    g.add_edge("executor", "checkpoint_hitl")
    g.add_edge("checkpoint_hitl", END)
    return g.compile()


graph = build()
