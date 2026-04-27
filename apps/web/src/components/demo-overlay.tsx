"use client";

import * as React from "react";
import { subscribeMetrics, type MetricEvent, type MetricStage } from "@/lib/metrics";
import { cn, formatMs } from "@/lib/utils";
import { Activity, X } from "lucide-react";

const MAX_EVENTS = 20;
const TOGGLE_KEYS = new Set(["d", "D"]); // tecla simple: D
const ALT_TRIGGER = "`"; // backtick también vale

const STAGE_COLOR: Record<MetricStage, string> = {
  STT: "text-blue-400",
  LLM: "text-primary",
  TTS: "text-purple-400",
  TOOL: "text-emerald-400",
  DB: "text-cyan-400",
  AGENT: "text-yellow-400",
};

export function DemoOverlay() {
  const [open, setOpen] = React.useState(false);
  const [events, setEvents] = React.useState<MetricEvent[]>([]);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Cmd/Ctrl + Shift + D, ó simple "`" cuando no estamos en input
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && (e.key === "d" || e.key === "D")) {
        e.preventDefault();
        setOpen((v) => !v);
        return;
      }
      const t = e.target as HTMLElement | null;
      const inEditable =
        t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
      if (!inEditable && e.key === ALT_TRIGGER) {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  React.useEffect(() => {
    return subscribeMetrics((m) => {
      setEvents((prev) => [m, ...prev].slice(0, MAX_EVENTS));
    });
  }, []);

  const totalsByStage = React.useMemo(() => {
    const acc: Record<string, { count: number; ms: number; tokIn: number; tokOut: number }> = {};
    for (const e of events) {
      const a = (acc[e.stage] ??= { count: 0, ms: 0, tokIn: 0, tokOut: 0 });
      a.count++;
      a.ms += e.ms ?? 0;
      a.tokIn += e.inputTokens ?? 0;
      a.tokOut += e.outputTokens ?? 0;
    }
    return acc;
  }, [events]);

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="fixed bottom-4 right-4 z-50 flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow-lg transition hover:border-primary/40 hover:text-foreground"
        title="Abrir demo overlay (` o ⌘⇧D)"
      >
        <Activity className="h-4 w-4" />
      </button>
    );
  }

  return (
    <div className="fixed bottom-4 right-4 z-50 w-[360px] max-w-[calc(100vw-2rem)] rounded-lg border border-border bg-card shadow-2xl animate-fade-in">
      <div className="flex items-center justify-between border-b border-border px-4 py-2">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-primary" />
          <span className="text-sm font-medium">Demo overlay</span>
          <span className="font-mono text-[10px] text-muted-foreground">{events.length}/{MAX_EVENTS}</span>
        </div>
        <button onClick={() => setOpen(false)} className="text-muted-foreground hover:text-foreground">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2 border-b border-border p-3 text-xs">
        {(Object.keys(totalsByStage) as MetricStage[]).map((s) => {
          const t = totalsByStage[s];
          return (
            <div key={s} className="rounded-md bg-secondary/50 p-2">
              <div className={cn("text-[10px] font-medium uppercase tracking-wider", STAGE_COLOR[s])}>
                {s}
              </div>
              <div className="mt-0.5 font-mono">{formatMs(t.ms / Math.max(t.count, 1))}<span className="text-muted-foreground"> avg</span></div>
              {t.tokIn + t.tokOut > 0 && (
                <div className="font-mono text-[10px] text-muted-foreground">
                  {t.tokIn}↓ {t.tokOut}↑ tok
                </div>
              )}
            </div>
          );
        })}
        {events.length === 0 && (
          <div className="col-span-3 py-2 text-center text-xs text-muted-foreground">
            Aún sin métricas. Usa la app para empezar a verlas.
          </div>
        )}
      </div>

      <div className="max-h-72 overflow-y-auto">
        {events.map((e) => (
          <div
            key={e.id}
            className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs odd:bg-secondary/20"
          >
            <span className={cn("w-12 font-mono font-medium", STAGE_COLOR[e.stage])}>{e.stage}</span>
            <span className="flex-1 truncate text-muted-foreground">{e.label ?? "—"}</span>
            <span className={cn("font-mono", e.ok ? "text-foreground" : "text-destructive")}>
              {e.ms !== undefined ? formatMs(e.ms) : "—"}
            </span>
          </div>
        ))}
      </div>

      <div className="border-t border-border px-3 py-1.5 text-[10px] text-muted-foreground">
        ` para ocultar · ⌘⇧D toggle
      </div>
    </div>
  );
}
