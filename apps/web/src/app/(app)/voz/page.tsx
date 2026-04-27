"use client";

import * as React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Mic, MicOff, Loader2, Volume2 } from "lucide-react";
import { cn, formatMs } from "@/lib/utils";
import { pushMetric } from "@/lib/metrics";

type Result = {
  transcript?: string;
  agentResponse?: string;
  audioMime?: string;
  audioBase64?: string;
  sttMs?: number;
  llmMs?: number;
  ttsMs?: number;
  totalMs?: number;
  agentFallback?: boolean;
  agentMeta?: { model?: string; input_tokens?: number; output_tokens?: number };
  error?: string;
};

type Status = "idle" | "recording" | "processing" | "playing";

export default function VoiceClient() {
  const [status, setStatus] = React.useState<Status>("idle");
  const [result, setResult] = React.useState<Result | null>(null);
  const [permError, setPermError] = React.useState<string | null>(null);
  const recorderRef = React.useRef<MediaRecorder | null>(null);
  const chunksRef = React.useRef<Blob[]>([]);
  const audioRef = React.useRef<HTMLAudioElement | null>(null);

  async function startRecord() {
    setPermError(null);
    setResult(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : "audio/webm";
      const rec = new MediaRecorder(stream, { mimeType: mime });
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: mime });
        await sendToServer(blob);
      };
      rec.start();
      recorderRef.current = rec;
      setStatus("recording");
    } catch (e) {
      setPermError(e instanceof Error ? e.message : "Permiso denegado o micrófono no disponible.");
    }
  }

  function stopRecord() {
    recorderRef.current?.stop();
    setStatus("processing");
  }

  async function sendToServer(blob: Blob) {
    const fd = new FormData();
    fd.append("audio", blob, "input.webm");
    try {
      const res = await fetch("/api/voice/process", { method: "POST", body: fd });
      const data: Result = await res.json();
      setResult(data);
      // Empuja métricas al demo overlay
      if (data.sttMs !== undefined) pushMetric({ stage: "STT", label: data.transcript?.slice(0, 40), ms: data.sttMs, ok: !data.error });
      if (data.llmMs !== undefined) pushMetric({
        stage: "LLM",
        label: data.agentFallback ? "eco (sin LLM)" : (data.agentResponse?.slice(0, 40) ?? ""),
        ms: data.llmMs,
        inputTokens: data.agentMeta?.input_tokens,
        outputTokens: data.agentMeta?.output_tokens,
        model: data.agentMeta?.model,
        ok: !data.agentFallback,
      });
      if (data.ttsMs !== undefined) pushMetric({ stage: "TTS", label: "ElevenLabs", ms: data.ttsMs, ok: Boolean(data.audioBase64) });
      if (data.audioBase64) {
        playAudio(data.audioBase64, data.audioMime ?? "audio/mpeg");
      } else {
        setStatus("idle");
      }
    } catch (e) {
      setResult({ error: e instanceof Error ? e.message : "network error" });
      setStatus("idle");
    }
  }

  function playAudio(b64: string, mime: string) {
    const bin = atob(b64);
    const buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([buf], { type: mime }));
    if (!audioRef.current) audioRef.current = new Audio();
    audioRef.current.src = url;
    audioRef.current.onended = () => setStatus("idle");
    audioRef.current.play();
    setStatus("playing");
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <p className="text-xs uppercase tracking-wider text-muted-foreground">Voz</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">Push-to-talk</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Mantén pulsado para grabar. Pipeline: Deepgram (STT) → agente → ElevenLabs (TTS).
        </p>
      </div>

      <Card>
        <CardContent className="flex flex-col items-center gap-4 py-12">
          <button
            onMouseDown={startRecord}
            onMouseUp={stopRecord}
            onTouchStart={startRecord}
            onTouchEnd={stopRecord}
            disabled={status === "processing" || status === "playing"}
            className={cn(
              "flex h-32 w-32 items-center justify-center rounded-full border-4 transition disabled:opacity-50",
              status === "recording" && "scale-110 border-destructive bg-destructive/20 animate-pulse-soft",
              status === "processing" && "border-primary bg-primary/10",
              status === "playing" && "border-primary bg-primary/20",
              status === "idle" && "border-border bg-card hover:border-primary/40 hover:bg-primary/5"
            )}
            aria-label="Mantén pulsado para grabar"
          >
            {status === "recording" && <Mic className="h-12 w-12 text-destructive" />}
            {status === "processing" && <Loader2 className="h-12 w-12 animate-spin text-primary" />}
            {status === "playing" && <Volume2 className="h-12 w-12 text-primary" />}
            {status === "idle" && <MicOff className="h-12 w-12 text-muted-foreground" />}
          </button>
          <p className="text-sm text-muted-foreground">
            {status === "idle" && "Mantén pulsado para grabar"}
            {status === "recording" && "Grabando… suelta para enviar"}
            {status === "processing" && "Transcribiendo + procesando + sintetizando…"}
            {status === "playing" && "Reproduciendo respuesta"}
          </p>
        </CardContent>
      </Card>

      {permError && (
        <Card className="border-destructive/40">
          <CardContent className="py-4 text-sm">
            <Badge variant="destructive" className="mr-2">Error</Badge>
            {permError}
          </CardContent>
        </Card>
      )}

      {result && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-base">
              <span>Resultado</span>
              {result.totalMs !== undefined && (
                <span className="font-mono text-xs text-muted-foreground">{formatMs(result.totalMs)}</span>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            {result.error && (
              <div>
                <Badge variant="destructive" className="mr-2">Error</Badge>
                {result.error}
              </div>
            )}
            {result.transcript && (
              <div>
                <p className="mb-1 text-xs uppercase tracking-wider text-muted-foreground">Transcripción</p>
                <p>{result.transcript}</p>
              </div>
            )}
            {result.agentResponse && (
              <div>
                <p className="mb-1 flex items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground">
                  Respuesta agente
                  {result.agentFallback && <Badge variant="warning">eco · sin LLM</Badge>}
                </p>
                <p>{result.agentResponse}</p>
              </div>
            )}
            <div className="flex gap-3 border-t border-border pt-3 text-xs text-muted-foreground">
              {result.sttMs !== undefined && <Latency label="STT" ms={result.sttMs} />}
              {result.llmMs !== undefined && <Latency label="LLM" ms={result.llmMs} />}
              {result.ttsMs !== undefined && <Latency label="TTS" ms={result.ttsMs} />}
              {result.agentMeta?.input_tokens !== undefined && (
                <span>{result.agentMeta.input_tokens} in · {result.agentMeta.output_tokens} out tokens</span>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Latency({ label, ms }: { label: string; ms: number }) {
  return (
    <span>
      {label}: <span className="font-mono">{formatMs(ms)}</span>
    </span>
  );
}
