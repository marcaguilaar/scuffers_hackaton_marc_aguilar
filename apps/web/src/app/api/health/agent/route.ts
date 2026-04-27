import { NextResponse } from "next/server";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

/**
 * Hace GET al /health del agente Python. El agente a su vez chequea
 * Anthropic y DB internamente y devuelve el status agregado.
 */
export async function GET() {
  const t0 = performance.now();
  const url = `${env.AGENT_URL}/health`;

  try {
    const res = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    const latencyMs = Math.round(performance.now() - t0);

    if (!res.ok) {
      return NextResponse.json({ status: "fail", message: `HTTP ${res.status}`, latencyMs });
    }

    const data = await res.json();
    const allOk = data?.status === "ok";

    return NextResponse.json({
      status: allOk ? "ok" : "warn",
      message: data?.message ?? (allOk ? "agent up" : "agent up · subsistemas con incidencias"),
      latencyMs,
      detail: data,
    });
  } catch (e) {
    return NextResponse.json({
      status: "fail",
      message:
        e instanceof Error
          ? `agent unreachable @ ${url}: ${e.message}`
          : `agent unreachable @ ${url}`,
      latencyMs: Math.round(performance.now() - t0),
    });
  }
}
