"""Cliente LLM con Anthropic primario + OpenAI/OpenRouter fallback.

Helpers:
- `claude_text(...)`: respuesta de texto libre.
- `claude_json(...)`: respuesta JSON parseada en un Pydantic model.
- `claude_classify(...)`: clasificación rápida con Haiku 4.5.

Cuando `app_openai_fallback_enabled=True` y Anthropic devuelve error,
se reintenta automáticamente con OpenAI (vía OpenRouter por defecto).
"""
from __future__ import annotations

import json
from typing import Any, Type, TypeVar

import anthropic
import httpx
from pydantic import BaseModel

from .settings import settings, has_anthropic, has_openai


T = TypeVar("T", bound=BaseModel)


_anthropic: anthropic.AsyncAnthropic | None = None
_openai_key: str = ""


def _client() -> anthropic.AsyncAnthropic:
    global _anthropic
    if _anthropic is None:
        if not has_anthropic():
            raise RuntimeError("ANTHROPIC_API_KEY vacía — el agente no puede operar")
        _anthropic = anthropic.AsyncAnthropic(api_key=settings.anthropic_api_key)
    return _anthropic


def _openai_key_str() -> str:
    return settings.app_openai_api_key or settings.app_openai_api_key_alt


async def claude_text(
    *,
    system: str,
    user: str,
    model: str | None = None,
    max_tokens: int = 1024,
    temperature: float = 0.2,
) -> tuple[str, dict[str, Any]]:
    """Llama a Claude. Devuelve `(texto, meta)` donde meta incluye tokens usados."""
    chosen = model or settings.anthropic_model_primary
    try:
        resp = await _client().messages.create(
            model=chosen,
            system=system,
            messages=[{"role": "user", "content": user}],
            max_tokens=max_tokens,
            temperature=temperature,
        )
        text = "".join(b.text for b in resp.content if b.type == "text")
        meta = {
            "model": chosen,
            "input_tokens": resp.usage.input_tokens,
            "output_tokens": resp.usage.output_tokens,
        }
        return text, meta
    except Exception as e:
        if settings.app_openai_fallback_enabled and has_openai():
            return await _openai_fallback_text(system, user, max_tokens, temperature, str(e))
        raise


async def _openai_fallback_text(
    system: str, user: str, max_tokens: int, temperature: float, anthropic_err: str
) -> tuple[str, dict[str, Any]]:
    async with httpx.AsyncClient(timeout=30) as c:
        r = await c.post(
            f"{settings.app_openai_base_url}/chat/completions",
            headers={"authorization": f"Bearer {_openai_key_str()}"},
            json={
                "model": settings.app_openai_model,
                "messages": [
                    {"role": "system", "content": system},
                    {"role": "user", "content": user},
                ],
                "max_tokens": max_tokens,
                "temperature": temperature,
            },
        )
        r.raise_for_status()
        data = r.json()
        text = data["choices"][0]["message"]["content"]
        usage = data.get("usage", {})
        meta = {
            "model": settings.app_openai_model,
            "fallback": True,
            "anthropic_error": anthropic_err[:120],
            "input_tokens": usage.get("prompt_tokens", 0),
            "output_tokens": usage.get("completion_tokens", 0),
        }
        return text, meta


async def claude_json(
    *,
    system: str,
    user: str,
    schema: Type[T],
    model: str | None = None,
    max_tokens: int = 1024,
) -> tuple[T, dict[str, Any]]:
    """Pide a Claude que devuelva JSON parseable como `schema`.

    Inyecta el JSON Schema de pydantic en el system prompt y obliga a empezar la
    respuesta con `{`.
    """
    schema_json = json.dumps(schema.model_json_schema(), ensure_ascii=False)
    system_full = (
        f"{system}\n\n"
        f"Devuelve EXCLUSIVAMENTE un JSON válido que cumpla este schema:\n{schema_json}\n"
        "No añadas markdown, comentarios ni texto fuera del JSON."
    )

    chosen = model or settings.anthropic_model_primary
    try:
        resp = await _client().messages.create(
            model=chosen,
            system=system_full,
            messages=[
                {"role": "user", "content": user},
                {"role": "assistant", "content": "{"},  # prefill: forzar JSON
            ],
            max_tokens=max_tokens,
            temperature=0,
        )
        raw = "{" + "".join(b.text for b in resp.content if b.type == "text")
        parsed = schema.model_validate_json(raw)
        meta = {
            "model": chosen,
            "input_tokens": resp.usage.input_tokens,
            "output_tokens": resp.usage.output_tokens,
        }
        return parsed, meta
    except Exception as e:
        if settings.app_openai_fallback_enabled and has_openai():
            text, meta = await _openai_fallback_text(
                system_full, user, max_tokens, 0.0, str(e)
            )
            # OpenAI puede devolver markdown — limpiamos
            cleaned = text.strip()
            if cleaned.startswith("```"):
                cleaned = cleaned.split("```", 2)[1]
                if cleaned.startswith("json"):
                    cleaned = cleaned[4:]
                cleaned = cleaned.strip("` \n")
            return schema.model_validate_json(cleaned), meta
        raise


async def claude_classify(
    *,
    system: str,
    user: str,
    schema: Type[T],
) -> tuple[T, dict[str, Any]]:
    """Clasificación rápida con Haiku 4.5."""
    return await claude_json(
        system=system,
        user=user,
        schema=schema,
        model=settings.anthropic_model_fast,
        max_tokens=400,
    )
