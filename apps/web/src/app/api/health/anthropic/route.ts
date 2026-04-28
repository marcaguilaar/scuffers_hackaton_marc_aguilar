import { NextResponse } from "next/server";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

/**
 * Llamada mínima a /v1/messages para verificar que la key de Anthropic
 * funciona. Pide 1 token de salida con Haiku para ser barato y rápido.
 */
export async function GET() {
  const t0 = performance.now();

  if (!env.ANTHROPIC_API_KEY) {
    // Si el fallback OpenRouter está activo, no es un fallo real — es intencional.
    if (env.APP_OPENAI_FALLBACK_ENABLED) {
      return NextResponse.json({
        status: "warn",
        message: "intencionalmente OFF · LLM via OpenRouter",
        latencyMs: Math.round(performance.now() - t0),
        detail: { fallbackEnabled: true },
      });
    }
    return NextResponse.json({
      status: "fail",
      message: "ANTHROPIC_API_KEY vacía y sin fallback activado",
      latencyMs: Math.round(performance.now() - t0),
    });
  }

  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: env.ANTHROPIC_MODEL_FAST,
        max_tokens: 1,
        messages: [{ role: "user", content: "ok" }],
      }),
    });

    const latencyMs = Math.round(performance.now() - t0);
    if (!res.ok) {
      const errBody = await res.text();
      return NextResponse.json({
        status: "fail",
        message: `HTTP ${res.status}: ${errBody.slice(0, 120)}`,
        latencyMs,
      });
    }
    const data = await res.json();
    return NextResponse.json({
      status: "ok",
      message: `${env.ANTHROPIC_MODEL_FAST} responded`,
      latencyMs,
      detail: { id: data.id, model: data.model },
    });
  } catch (e) {
    return NextResponse.json({
      status: "fail",
      message: e instanceof Error ? e.message : "Network error",
      latencyMs: Math.round(performance.now() - t0),
    });
  }
}
