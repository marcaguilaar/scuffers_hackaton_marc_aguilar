/**
 * Bus de métricas para el demo overlay.
 *
 * Cualquier componente cliente puede llamar a `pushMetric` cuando complete
 * una etapa relevante (STT, LLM, TTS, tool call) y el overlay las recoge
 * vía un CustomEvent.
 */
export type MetricStage = "STT" | "LLM" | "TTS" | "TOOL" | "DB" | "AGENT";

export interface MetricEvent {
  id: string;
  stage: MetricStage;
  label?: string;
  ms?: number;
  inputTokens?: number;
  outputTokens?: number;
  model?: string;
  ok: boolean;
  ts: number;
}

const EVENT_NAME = "scuffers:metric";

export function pushMetric(m: Omit<MetricEvent, "id" | "ts"> & { ts?: number }) {
  if (typeof window === "undefined") return;
  const ev: MetricEvent = {
    ...m,
    id: crypto.randomUUID(),
    ts: m.ts ?? Date.now(),
  };
  window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: ev }));
}

export function subscribeMetrics(cb: (m: MetricEvent) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (e: Event) => cb((e as CustomEvent<MetricEvent>).detail);
  window.addEventListener(EVENT_NAME, handler);
  return () => window.removeEventListener(EVENT_NAME, handler);
}
