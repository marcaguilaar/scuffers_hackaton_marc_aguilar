import { NextResponse } from "next/server";
import { env, has } from "@/lib/env";

export const dynamic = "force-dynamic";

/**
 * Verifica que la key de ElevenLabs autentica. Intentamos
 * GET /v1/user/subscription para leer saldo. Si la key tiene scope
 * acotado y no puede leer subscription (missing_permissions), aún la
 * consideramos OK — para TTS sólo hace falta scope de text-to-speech,
 * y el health check del agent confirmará que la generación funciona.
 */
export async function GET() {
  const t0 = performance.now();

  if (!has.elevenlabs()) {
    return NextResponse.json({
      status: "fail",
      message: "Falta APP_ELEVENLABS_API_KEY o APP_ELEVENLABS_VOICE_ID",
      latencyMs: Math.round(performance.now() - t0),
    });
  }

  try {
    const subRes = await fetch("https://api.elevenlabs.io/v1/user/subscription", {
      headers: { "xi-api-key": env.APP_ELEVENLABS_API_KEY! },
    });
    const latencyMs = Math.round(performance.now() - t0);
    const body = await subRes.json().catch(() => ({}));

    if (subRes.status === 401 && body?.detail?.status === "missing_permissions") {
      // Key válida, scope reducido. OK para TTS.
      return NextResponse.json({
        status: "ok",
        message: `key con scope TTS · voz ${env.APP_ELEVENLABS_VOICE_ID!.slice(0, 6)}…`,
        latencyMs,
        detail: { scope: "tts-only", model: env.APP_ELEVENLABS_MODEL_ID },
      });
    }

    if (!subRes.ok) {
      return NextResponse.json({
        status: "fail",
        message: `HTTP ${subRes.status}: ${body?.detail?.message ?? "auth failed"}`,
        latencyMs,
      });
    }

    const remaining = (body?.character_limit ?? 0) - (body?.character_count ?? 0);
    return NextResponse.json({
      status: remaining > 0 ? "ok" : "warn",
      message: `${remaining.toLocaleString("es-ES")} chars · voz ${env.APP_ELEVENLABS_VOICE_ID!.slice(0, 6)}…`,
      latencyMs,
      detail: {
        tier: body?.tier,
        model: env.APP_ELEVENLABS_MODEL_ID,
        characterLimit: body?.character_limit,
        characterCount: body?.character_count,
      },
    });
  } catch (e) {
    return NextResponse.json({
      status: "fail",
      message: e instanceof Error ? e.message : "Network error",
      latencyMs: Math.round(performance.now() - t0),
    });
  }
}
