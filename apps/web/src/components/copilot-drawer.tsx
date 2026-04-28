"use client";

import * as React from "react";
import { MessageSquare, X, Send, Loader2, Wrench, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

const AGENT_URL = process.env.NEXT_PUBLIC_AGENT_URL || "http://localhost:8000";

type Role = "user" | "assistant";
type ToolEvent = {
  type: "tool_call";
  tool: string;
  args: Record<string, unknown>;
  result_summary: string;
  latency_ms: number;
};

type Message = {
  role: Role;
  content: string;
  tools?: ToolEvent[];
  iterations?: number;
  tokens?: { input: number; output: number };
};

const SUGGESTIONS = [
  "¿qué hago ahora? resumen rápido",
  "VIPs en riesgo",
  "¿cómo va CUS-2033?",
  "estado del HOODIE-BLK-M",
  "patrones en los tickets",
];

export function CopilotDrawer() {
  const [open, setOpen] = React.useState(false);
  const [messages, setMessages] = React.useState<Message[]>([]);
  const [input, setInput] = React.useState("");
  const [thinking, setThinking] = React.useState(false);
  const scrollRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, thinking]);

  async function send(textOverride?: string) {
    const message = (textOverride ?? input).trim();
    if (!message || thinking) return;
    setInput("");
    const newUser: Message = { role: "user", content: message };
    const next = [...messages, newUser];
    setMessages(next);
    setThinking(true);
    try {
      const history = next.slice(0, -1).map((m) => ({ role: m.role, content: m.content }));
      const res = await fetch(`${AGENT_URL}/copilot/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message, history }),
      });
      const data = await res.json();
      setMessages([
        ...next,
        {
          role: "assistant",
          content: data.reply ?? "(sin respuesta)",
          tools: (data.events ?? []).filter((e: { type: string }) => e.type === "tool_call"),
          iterations: data.iterations,
          tokens: data.tokens,
        },
      ]);
    } catch (e) {
      setMessages([
        ...next,
        {
          role: "assistant",
          content: `Error: ${e instanceof Error ? e.message : "fallo de red"}`,
        },
      ]);
    } finally {
      setThinking(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  }

  return (
    <>
      {/* Botón flotante */}
      {!open && (
        <button
          onClick={() => setOpen(true)}
          className="fixed bottom-4 right-20 z-40 flex h-12 items-center gap-2 border border-foreground bg-foreground px-4 text-xs font-medium uppercase tracking-upper text-background shadow-overlay transition-colors duration-scf hover:bg-background hover:text-foreground"
        >
          <MessageSquare className="h-4 w-4" />
          Copiloto
        </button>
      )}

      {/* Drawer lateral */}
      <div
        className={cn(
          "fixed right-0 top-0 z-50 h-full w-full max-w-md border-l border-border bg-background shadow-overlay transition-transform duration-300",
          open ? "translate-x-0" : "translate-x-full pointer-events-none"
        )}
      >
        <div className="flex h-full flex-col">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-border bg-foreground px-4 py-3 text-background">
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 items-center justify-center bg-background text-foreground">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold">Copiloto Scuffers</p>
                <p className="text-[10px] uppercase tracking-eyebrow opacity-70">
                  Compañero virtual de operaciones · Gemini 2.5
                </p>
              </div>
            </div>
            <button
              onClick={() => setOpen(false)}
              className="text-background/70 transition-colors hover:text-background"
              aria-label="Cerrar"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Messages */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto bg-muted/30 px-4 py-4">
            {messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
                <Sparkles className="h-8 w-8 text-muted-foreground" />
                <div>
                  <p className="scf-eyebrow">Hola, soy tu copiloto</p>
                  <p className="mt-2 max-w-xs text-sm text-muted-foreground">
                    Pregúntame por el estado del lanzamiento, un cliente, un pedido, o pídeme que
                    proponga acciones al equipo.
                  </p>
                </div>
                <div className="mt-2 flex flex-col gap-1.5 self-stretch">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      onClick={() => send(s)}
                      className="border border-border bg-background px-3 py-2 text-left text-xs transition-colors hover:bg-foreground hover:text-background"
                    >
                      → {s}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {messages.map((m, i) => (
                  <MessageBubble key={i} message={m} />
                ))}
                {thinking && (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground animate-fade-in">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Razonando…
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Input */}
          <div className="border-t border-border bg-card p-3">
            <div className="flex items-end gap-2">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Pregunta lo que quieras al copiloto…"
                rows={2}
                disabled={thinking}
                className="flex-1 resize-none border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-foreground disabled:opacity-50"
              />
              <button
                onClick={() => send()}
                disabled={!input.trim() || thinking}
                className="inline-flex h-10 items-center gap-1 border border-foreground bg-foreground px-3 text-xs font-medium uppercase tracking-upper text-background transition-colors hover:bg-background hover:text-foreground disabled:opacity-50"
              >
                {thinking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              </button>
            </div>
            <p className="mt-1.5 text-[10px] uppercase tracking-eyebrow text-muted-foreground">
              Solo lectura · puede proponer acciones, no ejecutarlas
            </p>
          </div>
        </div>
      </div>
    </>
  );
}

function MessageBubble({ message }: { message: Message }) {
  const isUser = message.role === "user";

  return (
    <div className={cn("flex flex-col gap-2 animate-fade-in", isUser ? "items-end" : "items-start")}>
      {!isUser && message.tools && message.tools.length > 0 && (
        <div className="flex w-full flex-col gap-1">
          {message.tools.map((t, i) => (
            <ToolCallChip key={i} tool={t} index={i} />
          ))}
        </div>
      )}
      <div
        className={cn(
          "max-w-[85%] px-3 py-2 text-sm leading-relaxed whitespace-pre-line",
          isUser
            ? "bg-foreground text-background"
            : "border border-border bg-card text-foreground"
        )}
      >
        {message.content}
      </div>
      {!isUser && message.tokens && (
        <p className="text-[9px] font-mono text-muted-foreground">
          {message.iterations} iter · {message.tokens.input}↓ {message.tokens.output}↑ tok
        </p>
      )}
    </div>
  );
}

function ToolCallChip({ tool, index }: { tool: ToolEvent; index: number }) {
  const argSummary = Object.entries(tool.args)
    .map(([k, v]) => `${k}=${typeof v === "string" ? `"${v}"` : v}`)
    .join(", ");
  return (
    <div
      className="flex items-center gap-2 border-l-2 border-foreground bg-card/50 px-3 py-1.5 text-[11px] animate-fade-in"
      style={{ animationDelay: `${index * 80}ms`, animationFillMode: "both" }}
    >
      <Wrench className="h-3 w-3 shrink-0 text-foreground" />
      <span className="font-mono text-[10px]">
        {tool.tool}
        <span className="text-muted-foreground">({argSummary})</span>
      </span>
      <span className="ml-auto truncate text-[10px] text-muted-foreground">
        {tool.result_summary} · {tool.latency_ms}ms
      </span>
    </div>
  );
}
