"use client";

import * as React from "react";
import { Mail, Send, Sparkles, X, Loader2, Instagram, ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "./ui/badge";

const AGENT_URL = process.env.NEXT_PUBLIC_AGENT_URL || "http://localhost:8000";

// ────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────
type Action = {
  id?: string | null;
  rank: number;
  action_type: string;
  target_id: string;
  title: string;
  reason: string;
  expected_impact: string;
  evidence?: Record<string, unknown> & {
    customer_id?: string;
    is_vip?: boolean;
    ltv?: number;
    order_id?: string;
    channel?: string;
    message?: string;
    message_template?: string;
    ticket_id?: string;
  };
  draft_channel?: string | null;
  draft_subject?: string | null;
  draft_body?: string | null;
  owner: string;
  vertical: string;
};

interface HitlModalProps {
  action: Action | null;
  onClose: () => void;
  onExecuted: (id: string, editedBody: string | null) => void;
}

// ────────────────────────────────────────────────
// Modal container — detecta canal y elige vista
// ────────────────────────────────────────────────
export function HitlModal({ action, onClose, onExecuted }: HitlModalProps) {
  const [draft, setDraft] = React.useState<{
    channel: string;
    subject: string | null;
    body: string;
  } | null>(null);
  const [generating, setGenerating] = React.useState(false);
  const [executing, setExecuting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Cuando se abre con una nueva acción: cargar draft (existente o generar)
  React.useEffect(() => {
    if (!action) {
      setDraft(null);
      setError(null);
      return;
    }
    if (action.draft_body) {
      setDraft({
        channel: action.draft_channel ?? inferChannel(action),
        subject: action.draft_subject ?? null,
        body: action.draft_body,
      });
    } else {
      // Generar on-demand
      void generate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [action?.id]);

  async function generate() {
    if (!action?.id) return;
    setGenerating(true);
    setError(null);
    try {
      const res = await fetch(`${AGENT_URL}/ops/actions/${action.id}/draft`, {
        method: "POST",
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error ?? "no se pudo generar");
      setDraft({
        channel: data.draft_channel ?? inferChannel(action),
        subject: data.draft_subject,
        body: data.draft_body,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "error generando draft");
    } finally {
      setGenerating(false);
    }
  }

  async function execute(editedBody: string) {
    if (!action?.id) return;
    setExecuting(true);
    setError(null);
    try {
      const res = await fetch(`${AGENT_URL}/ops/actions/${action.id}/execute`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ decided_by: "humano", edited_body: editedBody }),
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error ?? "no se pudo ejecutar");
      onExecuted(action.id, editedBody);
    } catch (e) {
      setError(e instanceof Error ? e.message : "error ejecutando");
    } finally {
      setExecuting(false);
    }
  }

  if (!action) return null;

  const channel = draft?.channel ?? inferChannel(action);
  const isInstagram = channel === "instagram_dm";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/60 p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden border border-border bg-background shadow-overlay"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border bg-foreground px-5 py-3 text-background">
          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="text-background/70 transition-colors hover:text-background"
              aria-label="Cerrar"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2">
              {isInstagram ? <Instagram className="h-4 w-4" /> : <Mail className="h-4 w-4" />}
              <span className="text-[11px] uppercase tracking-eyebrow">
                HITL · {isInstagram ? "Instagram DM" : "Email"} · acción #{action.rank}
              </span>
            </div>
          </div>
          <button onClick={onClose} aria-label="Cerrar">
            <X className="h-4 w-4 text-background/70 transition-colors hover:text-background" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto">
          {generating ? (
            <DraftLoading />
          ) : error ? (
            <DraftError message={error} onRetry={generate} />
          ) : draft ? (
            isInstagram ? (
              <HitlIgView action={action} draft={draft} onSend={execute} executing={executing} />
            ) : (
              <HitlEmailView action={action} draft={draft} onSend={execute} executing={executing} />
            )
          ) : null}
        </div>

        {/* Action info footer */}
        <div className="border-t border-border bg-muted/30 px-5 py-3">
          <p className="text-[11px] uppercase tracking-eyebrow text-muted-foreground">
            Razón del agente
          </p>
          <p className="mt-1 text-sm">{action.reason}</p>
        </div>
      </div>
    </div>
  );
}

function DraftLoading() {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-8 py-20">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      <p className="scf-eyebrow">Generando draft con Gemini…</p>
      <p className="text-xs text-muted-foreground">Suele tardar 3–5 s</p>
    </div>
  );
}

function DraftError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-8 py-16 text-center">
      <p className="scf-eyebrow text-destructive">Error generando draft</p>
      <p className="max-w-md text-sm text-muted-foreground">{message}</p>
      <button
        onClick={onRetry}
        className="mt-2 inline-flex h-9 items-center gap-2 border border-foreground bg-transparent px-4 text-xs font-medium uppercase tracking-upper transition-colors hover:bg-foreground hover:text-background"
      >
        <Sparkles className="h-3.5 w-3.5" /> Reintentar
      </button>
    </div>
  );
}

// ────────────────────────────────────────────────
// HitlEmailView — Gmail-like
// ────────────────────────────────────────────────
function HitlEmailView({
  action,
  draft,
  onSend,
  executing,
}: {
  action: Action;
  draft: { channel: string; subject: string | null; body: string };
  onSend: (body: string) => void;
  executing: boolean;
}) {
  const [body, setBody] = React.useState(draft.body);
  const [subject, setSubject] = React.useState(draft.subject ?? action.title);

  const customerId = action.evidence?.customer_id ?? action.target_id;
  const ltv = action.evidence?.ltv;
  const isVip = action.evidence?.is_vip;
  const orderId = action.evidence?.order_id;
  const customerEmail = `${(customerId as string).toLowerCase()}@scuffers.com`;
  const originalMessage = action.evidence?.message ?? action.evidence?.message_template;

  return (
    <div className="px-5 py-4">
      {/* Email metadata */}
      <div className="space-y-2 border-b border-border pb-4">
        <EmailRow label="De">
          <span>Scuffers Customer Care</span>
          <span className="ml-2 text-muted-foreground">&lt;cuidado@scuffers.com&gt;</span>
        </EmailRow>
        <EmailRow label="Para">
          <span>{customerEmail}</span>
          {isVip && <Badge variant="solid" className="ml-2">VIP · {Number(ltv ?? 0).toFixed(0)}€ LTV</Badge>}
        </EmailRow>
        <EmailRow label="Asunto">
          <input
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="flex-1 border-0 bg-transparent p-0 text-sm font-medium focus:outline-none focus:ring-0"
          />
        </EmailRow>
        {orderId ? <EmailRow label="Pedido"><span className="font-mono text-xs">{orderId as string}</span></EmailRow> : null}
      </div>

      {/* Original message (if any) */}
      {originalMessage && (
        <div className="my-4 border-l-2 border-border pl-3 text-xs text-muted-foreground">
          <p className="scf-eyebrow mb-1">Mensaje original del cliente</p>
          <p className="italic">«{originalMessage as string}»</p>
        </div>
      )}

      {/* Body editable */}
      <div className="my-4">
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={Math.max(8, body.split("\n").length + 2)}
          className="w-full resize-none border-0 bg-transparent p-0 text-sm leading-relaxed focus:outline-none focus:ring-0"
        />
        <div className="mt-3 border-t border-border pt-3 text-xs text-muted-foreground">
          <p>—</p>
          <p>Equipo Scuffers</p>
          <p className="text-[10px] uppercase tracking-eyebrow">® Everyday Urban Aesthetics</p>
        </div>
      </div>

      {/* Footer actions */}
      <div className="-mx-5 -mb-4 mt-6 flex items-center justify-between gap-2 border-t border-border bg-card px-5 py-3">
        <div className="text-[11px] uppercase tracking-eyebrow text-muted-foreground">
          Generado por Gemini · revísalo antes de enviar
        </div>
        <button
          onClick={() => onSend(body)}
          disabled={executing}
          className={cn(
            "inline-flex h-10 items-center gap-2 border border-foreground bg-foreground px-5 text-xs font-medium uppercase tracking-upper text-background transition-colors duration-scf",
            "hover:bg-background hover:text-foreground disabled:opacity-60"
          )}
        >
          {executing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
          Aprobar y enviar
        </button>
      </div>
    </div>
  );
}

function EmailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 text-xs">
      <span className="w-16 shrink-0 uppercase tracking-eyebrow text-muted-foreground">{label}</span>
      <div className="flex flex-1 items-center text-foreground">{children}</div>
    </div>
  );
}

// ────────────────────────────────────────────────
// HitlIgView — Instagram DM con burbujas
// ────────────────────────────────────────────────
function HitlIgView({
  action,
  draft,
  onSend,
  executing,
}: {
  action: Action;
  draft: { channel: string; subject: string | null; body: string };
  onSend: (body: string) => void;
  executing: boolean;
}) {
  const [reply, setReply] = React.useState(draft.body);

  const customerId = (action.evidence?.customer_id ?? action.target_id) as string;
  const isVip = action.evidence?.is_vip;
  const ltv = action.evidence?.ltv;
  const customerHandle = `@${customerId.toLowerCase().replace(/-/g, "_")}`;
  const originalMessage =
    (action.evidence?.message as string | undefined) ??
    (action.evidence?.message_template as string | undefined) ??
    "—";

  // Avatar real desde dicebear (deterministic, sin auth)
  const avatarUrl = `https://api.dicebear.com/7.x/avataaars/svg?seed=${customerId}&backgroundColor=eaeaea`;

  // Splitea las "burbujas" del draft por dobles saltos de línea
  const replyBubbles = reply.split(/\n\s*\n/).filter(Boolean);

  return (
    <div className="flex flex-col">
      {/* IG Header */}
      <div className="flex items-center gap-3 border-b border-border bg-card px-5 py-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={avatarUrl}
          alt=""
          className="h-9 w-9 rounded-full border border-border bg-muted"
        />
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold">{customerHandle}</span>
            {isVip && <Badge variant="solid">VIP · {Number(ltv ?? 0).toFixed(0)}€</Badge>}
          </div>
          <p className="text-[10px] uppercase tracking-eyebrow text-muted-foreground">
            Activo ahora · Instagram DM
          </p>
        </div>
      </div>

      {/* Chat thread */}
      <div className="flex flex-col gap-2 bg-muted/40 p-5">
        {/* Mensaje del cliente (izquierda, gris) */}
        <Bubble side="left">{originalMessage}</Bubble>

        {/* Separador "draft pendiente" */}
        <div className="my-2 flex items-center gap-2 self-center text-[10px] uppercase tracking-eyebrow text-muted-foreground">
          <span className="h-px w-8 bg-border" />
          Borrador pendiente de aprobación
          <span className="h-px w-8 bg-border" />
        </div>

        {/* Burbujas del draft (derecha, ink) */}
        {replyBubbles.map((b, i) => (
          <Bubble key={i} side="right" pending>
            {b}
          </Bubble>
        ))}
      </div>

      {/* Input editable + acciones */}
      <div className="border-t border-border bg-card px-5 py-3">
        <p className="scf-eyebrow mb-2">Editar respuesta antes de enviar</p>
        <textarea
          value={reply}
          onChange={(e) => setReply(e.target.value)}
          rows={4}
          className="w-full resize-none border border-border bg-background p-3 text-sm leading-relaxed focus:outline-none focus:ring-1 focus:ring-foreground"
        />
        <div className="mt-3 flex items-center justify-between">
          <span className="text-[10px] uppercase tracking-eyebrow text-muted-foreground">
            Separa burbujas con doble línea en blanco
          </span>
          <button
            onClick={() => onSend(reply)}
            disabled={executing}
            className={cn(
              "inline-flex h-10 items-center gap-2 border border-foreground bg-foreground px-5 text-xs font-medium uppercase tracking-upper text-background transition-colors duration-scf",
              "hover:bg-background hover:text-foreground disabled:opacity-60"
            )}
          >
            {executing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            Enviar
          </button>
        </div>
      </div>
    </div>
  );
}

function Bubble({
  side,
  pending,
  children,
}: {
  side: "left" | "right";
  pending?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "max-w-[78%] rounded-lg px-4 py-2 text-sm leading-relaxed whitespace-pre-line",
        side === "left"
          ? "self-start rounded-bl-sm bg-card text-foreground"
          : "self-end rounded-br-sm",
        side === "right" && !pending && "bg-foreground text-background",
        side === "right" && pending && "border-2 border-dashed border-foreground/40 bg-foreground/5 text-foreground"
      )}
    >
      {children}
    </div>
  );
}

// ────────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────────
function inferChannel(action: Action): string {
  const ch = (action.evidence?.channel ?? "email") as string;
  return ch.toLowerCase();
}
