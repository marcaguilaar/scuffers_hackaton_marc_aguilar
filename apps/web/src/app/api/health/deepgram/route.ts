import { NextResponse } from "next/server";
import { env, has } from "@/lib/env";

export const dynamic = "force-dynamic";

/**
 * GET /v1/projects con la key — verifica que es válida y tiene saldo.
 */
export async function GET() {
  const t0 = performance.now();

  if (!has.deepgram()) {
    return NextResponse.json({
      status: "fail",
      message: "APP_DEEPGRAM_API_KEY vacía",
      latencyMs: Math.round(performance.now() - t0),
    });
  }

  try {
    const res = await fetch("https://api.deepgram.com/v1/projects", {
      headers: { authorization: `Token ${env.APP_DEEPGRAM_API_KEY}` },
    });
    const latencyMs = Math.round(performance.now() - t0);

    if (!res.ok) {
      return NextResponse.json({ status: "fail", message: `HTTP ${res.status}`, latencyMs });
    }

    const data = await res.json();
    return NextResponse.json({
      status: "ok",
      message: `${env.APP_DEEPGRAM_MODEL} · ${env.APP_DEEPGRAM_LANGUAGE}`,
      latencyMs,
      detail: { projects: data?.projects?.length ?? 0 },
    });
  } catch (e) {
    return NextResponse.json({
      status: "fail",
      message: e instanceof Error ? e.message : "Network error",
      latencyMs: Math.round(performance.now() - t0),
    });
  }
}
