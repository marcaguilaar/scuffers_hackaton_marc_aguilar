"use client";

import * as React from "react";
import { CheckCircle2, XCircle, Loader2, AlertCircle } from "lucide-react";
import { cn, formatMs } from "@/lib/utils";

export type HealthStatus = "ok" | "fail" | "warn" | "loading";

export interface HealthResult {
  status: HealthStatus;
  message?: string;
  latencyMs?: number;
  detail?: Record<string, unknown>;
}

export interface HealthCardProps {
  title: string;
  subtitle: string;
  endpoint: string;
}

/**
 * Health card — flat, hairline border, sin radius, sin shadow.
 * El color del borde izquierdo (3px) indica el estado, manteniendo el
 * resto de la card monocromática editorial.
 */
export function HealthCard({ title, subtitle, endpoint }: HealthCardProps) {
  const [result, setResult] = React.useState<HealthResult>({ status: "loading" });

  const check = React.useCallback(async () => {
    setResult({ status: "loading" });
    const t0 = performance.now();
    try {
      const res = await fetch(endpoint, { cache: "no-store" });
      const data = await res.json();
      setResult({
        status: data.status ?? (res.ok ? "ok" : "fail"),
        message: data.message,
        latencyMs: data.latencyMs ?? Math.round(performance.now() - t0),
        detail: data.detail,
      });
    } catch (e) {
      setResult({
        status: "fail",
        message: e instanceof Error ? e.message : "Network error",
        latencyMs: Math.round(performance.now() - t0),
      });
    }
  }, [endpoint]);

  React.useEffect(() => {
    check();
  }, [check]);

  return (
    <button
      onClick={check}
      className={cn(
        "group relative flex flex-col gap-2 border border-border bg-card p-5 text-left transition-colors duration-scf ease-scf hover:bg-muted/40",
        // Borde izquierdo coloreado por estado — 3px solid
        "border-l-[3px]",
        result.status === "ok" && "border-l-success",
        result.status === "fail" && "border-l-destructive",
        result.status === "warn" && "border-l-scf-mustard",
        result.status === "loading" && "border-l-border"
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <StatusIcon status={result.status} />
          <span className="font-display text-sm font-semibold uppercase tracking-upper">
            {title}
          </span>
        </div>
        {typeof result.latencyMs === "number" && (
          <span className="font-mono text-[10px] uppercase tracking-eyebrow text-muted-foreground">
            {formatMs(result.latencyMs)}
          </span>
        )}
      </div>
      <p className="text-[11px] uppercase tracking-eyebrow text-muted-foreground">{subtitle}</p>
      {result.message && (
        <p
          className={cn(
            "truncate font-mono text-[11px]",
            result.status === "ok" && "text-success",
            result.status === "fail" && "text-destructive",
            result.status === "warn" && "text-scf-mustard",
            result.status === "loading" && "text-muted-foreground"
          )}
          title={result.message}
        >
          {result.message}
        </p>
      )}
    </button>
  );
}

function StatusIcon({ status }: { status: HealthStatus }) {
  const cls = "h-3.5 w-3.5 shrink-0";
  switch (status) {
    case "ok":
      return <CheckCircle2 className={cn(cls, "text-success")} />;
    case "fail":
      return <XCircle className={cn(cls, "text-destructive")} />;
    case "warn":
      return <AlertCircle className={cn(cls, "text-scf-mustard")} />;
    case "loading":
      return <Loader2 className={cn(cls, "animate-spin text-muted-foreground")} />;
  }
}
