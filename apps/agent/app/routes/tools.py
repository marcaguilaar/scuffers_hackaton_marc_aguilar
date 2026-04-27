"""POST /tools/{nombre} — invoca un tool aislado, sin grafo.

Útil para probar cada tool individualmente desde curl/UI sin pasar por
el planner.
"""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from ..tools import REGISTRY


router = APIRouter(prefix="/tools", tags=["tools"])


def _input_cls(tool_mod):
    return next(
        v for k, v in vars(tool_mod).items()
        if isinstance(v, type) and issubclass(v, BaseModel) and k.endswith("Input")
    )


@router.get("")
async def list_tools() -> dict[str, Any]:
    """Lista los 5 tools registrados con su schema de entrada."""
    out = []
    for name, mod in REGISTRY.items():
        cls = _input_cls(mod)
        out.append({
            "name": name,
            "module": mod.__name__,
            "input_schema": cls.model_json_schema(),
            "doc": (mod.__doc__ or "").strip().split("\n")[0],
        })
    return {"tools": out}


@router.post("/{name}")
async def invoke(name: str, body: dict[str, Any]) -> dict[str, Any]:
    if name not in REGISTRY:
        raise HTTPException(404, f"tool '{name}' no existe")
    tool_mod = REGISTRY[name]
    try:
        parsed = _input_cls(tool_mod).model_validate(body)
    except Exception as e:
        raise HTTPException(422, f"input inválido: {e}")
    output = await tool_mod.run(parsed)
    return output.model_dump()
