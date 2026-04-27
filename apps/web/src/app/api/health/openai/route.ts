import { NextResponse } from "next/server";
import { env, has } from "@/lib/env";

export const dynamic = "force-dynamic";

/**
 * Verifica que la base URL de OpenAI/OpenRouter responde con un /models GET.
 * Si el fallback está apagado vía APP_OPENAI_FALLBACK_ENABLED=false, lo
 * marcamos como "warn" en lugar de "ok" para señalar que está cableado pero
 * intencionalmente OFF.
 */
export async function GET() {
  const t0 = performance.now();

  if (!has.openai()) {
    return NextResponse.json({
      status: "fail",
      message: "Sin APP_OPENAI_API_KEY ni _ALT en .env",
      latencyMs: Math.round(performance.now() - t0),
    });
  }

  const apiKey = env.APP_OPENAI_API_KEY || env.APP_OPENAI_API_KEY_ALT!;

  try {
    const res = await fetch(`${env.APP_OPENAI_BASE_URL}/models`, {
      headers: { authorization: `Bearer ${apiKey}` },
    });
    const latencyMs = Math.round(performance.now() - t0);

    if (!res.ok) {
      return NextResponse.json({
        status: "fail",
        message: `HTTP ${res.status}`,
        latencyMs,
      });
    }

    const data = await res.json();
    const count = Array.isArray(data?.data) ? data.data.length : 0;

    return NextResponse.json({
      status: env.APP_OPENAI_FALLBACK_ENABLED ? "ok" : "warn",
      message: env.APP_OPENAI_FALLBACK_ENABLED
        ? `cableado · ${count} modelos`
        : `cableado pero OFF (${count} modelos)`,
      latencyMs,
      detail: { baseUrl: env.APP_OPENAI_BASE_URL, fallback: env.APP_OPENAI_FALLBACK_ENABLED },
    });
  } catch (e) {
    return NextResponse.json({
      status: "fail",
      message: e instanceof Error ? e.message : "Network error",
      latencyMs: Math.round(performance.now() - t0),
    });
  }
}
