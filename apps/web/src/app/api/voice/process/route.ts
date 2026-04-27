import { NextRequest, NextResponse } from "next/server";
import { env, has } from "@/lib/env";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Pipeline push-to-talk:
 *   1. Recibe audio del navegador (form-data, key="audio").
 *   2. Deepgram → transcript en español.
 *   3. POST al agente /chat con la transcripción → respuesta del LLM.
 *      Si el agente devuelve 503 (sin ANTHROPIC_API_KEY), se hace eco
 *      de la transcripción para que la cadena STT→TTS sigue siendo
 *      verificable visualmente.
 *   4. ElevenLabs TTS → audio mp3 base64.
 *
 * Devuelve un JSON con métricas por etapa para el demo overlay.
 */
export async function POST(req: NextRequest) {
  const overall0 = performance.now();
  const form = await req.formData();
  const audio = form.get("audio");

  if (!(audio instanceof Blob)) {
    return NextResponse.json({ error: "missing 'audio' file" }, { status: 400 });
  }

  // ---------- 1. STT ----------
  if (!has.deepgram()) {
    return NextResponse.json({ error: "Deepgram no configurado" }, { status: 503 });
  }

  const sttT0 = performance.now();
  const audioBuf = Buffer.from(await audio.arrayBuffer());
  const sttRes = await fetch(
    `https://api.deepgram.com/v1/listen?model=${env.APP_DEEPGRAM_MODEL}&language=${env.APP_DEEPGRAM_LANGUAGE}&smart_format=true`,
    {
      method: "POST",
      headers: {
        authorization: `Token ${env.APP_DEEPGRAM_API_KEY}`,
        "content-type": audio.type || "audio/webm",
      },
      body: audioBuf,
    }
  );
  const sttMs = Math.round(performance.now() - sttT0);

  if (!sttRes.ok) {
    const errBody = await sttRes.text();
    return NextResponse.json(
      { error: `Deepgram HTTP ${sttRes.status}`, detail: errBody.slice(0, 200) },
      { status: 502 }
    );
  }
  const sttData = await sttRes.json();
  const transcript: string =
    sttData?.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? "";

  if (!transcript.trim()) {
    return NextResponse.json(
      { error: "Audio sin habla detectada", sttMs, transcript: "" },
      { status: 200 }
    );
  }

  // ---------- 2. Agente ----------
  const llmT0 = performance.now();
  let agentResponse = "";
  let agentMeta: { model?: string; input_tokens?: number; output_tokens?: number } = {};
  let agentFallback = false;

  try {
    const chatRes = await fetch(`${env.AGENT_URL}/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: transcript }),
      signal: AbortSignal.timeout(20000),
    });

    if (chatRes.ok) {
      const chatData = await chatRes.json();
      // El output del tool puede tener un draft (responder_*) o accion_sugerida (triage)
      const r = chatData.tool_output?.result ?? {};
      agentResponse =
        r.draft ?? r.accion_sugerida ?? r.tema ?? JSON.stringify(r).slice(0, 240);
      agentMeta = chatData.tool_output?.meta ?? {};
    } else {
      // Eco si el agente no puede operar (ej. ANTHROPIC vacía)
      agentResponse = `Te he oído decir: ${transcript}`;
      agentFallback = true;
    }
  } catch {
    agentResponse = `Te he oído decir: ${transcript}`;
    agentFallback = true;
  }
  const llmMs = Math.round(performance.now() - llmT0);

  // ---------- 3. TTS ----------
  if (!has.elevenlabs()) {
    return NextResponse.json(
      { transcript, agentResponse, sttMs, llmMs, agentFallback, error: "ElevenLabs no configurado" },
      { status: 200 }
    );
  }

  const ttsT0 = performance.now();
  const ttsRes = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${env.APP_ELEVENLABS_VOICE_ID}?output_format=mp3_44100_128`,
    {
      method: "POST",
      headers: {
        "xi-api-key": env.APP_ELEVENLABS_API_KEY!,
        "content-type": "application/json",
        accept: "audio/mpeg",
      },
      body: JSON.stringify({
        text: agentResponse,
        model_id: env.APP_ELEVENLABS_MODEL_ID,
      }),
    }
  );
  const ttsMs = Math.round(performance.now() - ttsT0);

  if (!ttsRes.ok) {
    const errBody = await ttsRes.text();
    return NextResponse.json(
      {
        transcript,
        agentResponse,
        sttMs,
        llmMs,
        ttsMs,
        agentFallback,
        error: `ElevenLabs HTTP ${ttsRes.status}: ${errBody.slice(0, 200)}`,
      },
      { status: 200 }
    );
  }

  const audioBytes = Buffer.from(await ttsRes.arrayBuffer());
  const audioBase64 = audioBytes.toString("base64");

  return NextResponse.json({
    transcript,
    agentResponse,
    audioMime: "audio/mpeg",
    audioBase64,
    sttMs,
    llmMs,
    ttsMs,
    totalMs: Math.round(performance.now() - overall0),
    agentFallback,
    agentMeta,
  });
}
