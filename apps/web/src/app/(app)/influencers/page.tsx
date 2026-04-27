"use client";

import * as React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Users, Sparkles } from "lucide-react";
import { formatMs } from "@/lib/utils";
import { pushMetric } from "@/lib/metrics";

type Ranked = {
  influencer_id: string;
  handle: string;
  nombre: string;
  score: number;
  razon: string;
};

type Result = {
  result: { ranking: Ranked[]; presupuesto: number; vertical: string | null };
  meta?: { input_tokens?: number; output_tokens?: number; model?: string };
};

const AGENT_URL = process.env.NEXT_PUBLIC_AGENT_URL || "http://localhost:8000";

export default function InfluencersPage() {
  const [presupuesto, setPresupuesto] = React.useState(5000);
  const [vertical, setVertical] = React.useState("streetwear");
  const [data, setData] = React.useState<Result | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [latencyMs, setLatencyMs] = React.useState<number | null>(null);

  async function rank() {
    setLoading(true);
    setError(null);
    setData(null);
    const t0 = performance.now();
    try {
      const res = await fetch(`${AGENT_URL}/tools/priorizar_influencer`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ presupuesto, vertical: vertical || undefined, top_n: 10 }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || body.error || `HTTP ${res.status}`);
      }
      const json = await res.json();
      setData(json);
      const ms = Math.round(performance.now() - t0);
      setLatencyMs(ms);
      pushMetric({
        stage: "TOOL",
        label: `priorizar_influencer (${json.result?.ranking?.length ?? 0})`,
        ms,
        inputTokens: json.meta?.input_tokens,
        outputTokens: json.meta?.output_tokens,
        model: json.meta?.model,
        ok: true,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <p className="text-xs uppercase tracking-wider text-muted-foreground">Marketing</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">Ranking de influencers</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Llama a <code className="rounded bg-muted px-1 text-xs">priorizar_influencer</code> con tu
          presupuesto y vertical. Score combina engagement + ventas atribuidas + CPM.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Parámetros</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <label className="space-y-1 text-sm">
              <span className="text-muted-foreground">Presupuesto (€)</span>
              <input
                type="number"
                min={100}
                step={100}
                value={presupuesto}
                onChange={(e) => setPresupuesto(Number(e.target.value))}
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
              />
            </label>
            <label className="space-y-1 text-sm">
              <span className="text-muted-foreground">Vertical</span>
              <input
                value={vertical}
                onChange={(e) => setVertical(e.target.value)}
                placeholder="streetwear, music, lifestyle…"
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
              />
            </label>
            <div className="flex items-end">
              <button
                onClick={rank}
                disabled={loading}
                className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4" />
                {loading ? "Calculando…" : "Calcular ranking"}
              </button>
            </div>
          </div>
          {latencyMs !== null && data && (
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span>Latencia: {formatMs(latencyMs)}</span>
              {data.meta?.model && <Badge variant="outline">{data.meta.model}</Badge>}
              {data.meta?.input_tokens !== undefined && (
                <span>{data.meta.input_tokens} in · {data.meta.output_tokens} out tokens</span>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {loading && (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      )}

      {error && (
        <Card className="border-destructive/40">
          <CardContent className="py-4 text-sm">
            <Badge variant="destructive" className="mr-2">Error</Badge>
            {error}
          </CardContent>
        </Card>
      )}

      {data && data.result.ranking.length === 0 && (
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title="Sin influencers para esos filtros"
          description="Carga el seed de Phase 6 o relaja la vertical."
        />
      )}

      {data && data.result.ranking.length > 0 && (
        <div className="space-y-2">
          {data.result.ranking.map((r, i) => (
            <Card key={r.influencer_id} className="transition hover:border-primary/40">
              <CardContent className="flex items-center gap-4 p-4">
                <div className="text-2xl font-bold tabular-nums text-muted-foreground">{i + 1}</div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">@{r.handle}</span>
                    <span className="text-sm text-muted-foreground">· {r.nombre}</span>
                  </div>
                  <p className="mt-0.5 text-sm text-muted-foreground">{r.razon}</p>
                </div>
                <div className="text-right">
                  <div className="font-mono text-sm font-medium">{r.score.toFixed(1)}</div>
                  <div className="text-xs text-muted-foreground">score</div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
