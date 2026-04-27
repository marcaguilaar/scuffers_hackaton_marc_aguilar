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
        "group relative flex flex-col gap-2 rounded-lg border bg-card p-5 text-left transition",
        "hover:border-primary/40 hover:shadow-lg hover:shadow-primary/5",
        result.status === "ok" && "border-success/40",
        result.status === "fail" && "border-destructive/40",
        result.status === "warn" && "border-yellow-500/40",
        result.status === "loading" && "border-border"
      )}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <StatusIcon status={result.status} />
          <span className="font-medium tracking-tight">{title}</span>
        </div>
        {typeof result.latencyMs === "number" && (
          <span className="font-mono text-xs text-muted-foreground">{formatMs(result.latencyMs)}</span>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{subtitle}</p>
      {result.message && (
        <p
          className={cn(
            "truncate font-mono text-xs",
            result.status === "ok" && "text-success",
            result.status === "fail" && "text-destructive",
            result.status === "warn" && "text-yellow-600 dark:text-yellow-400",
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
  const cls = "h-4 w-4 shrink-0";
  switch (status) {
    case "ok":
      return <CheckCircle2 className={cn(cls, "text-success")} />;
    case "fail":
      return <XCircle className={cn(cls, "text-destructive")} />;
    case "warn":
      return <AlertCircle className={cn(cls, "text-yellow-500")} />;
    case "loading":
      return <Loader2 className={cn(cls, "animate-spin text-muted-foreground")} />;
  }
}
