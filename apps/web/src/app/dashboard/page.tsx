"use client";

import * as React from "react";
import { Loader2, RefreshCw, Check, X, AlertTriangle, ShoppingBag, Inbox, Coins, Truck, Crown, Users, MessagesSquare, Send } from "lucide-react";
import { cn, formatMs } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { pushMetric } from "@/lib/metrics";
import { HitlModal } from "@/components/hitl-modal";

const COMMS_ACTIONS = new Set(["contact_proactive", "escalate_ticket", "proactive_comms"]);

const AGENT_URL = process.env.NEXT_PUBLIC_AGENT_URL || "http://localhost:8000";

// ────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────
type Kpis = {
  orders_total: number;
  orders_active: number;
  skus_at_risk: number;
  tickets_open: number;
  tickets_urgent: number;
  budget_at_risk_eur: number;
  vips_at_risk: number;
  shipping_enriched: number;
  shipping_in_risk: number;
};

type Action = {
  id?: string | null;
  rank: number;
  action_type: string;
  target_id: string;
  target_kind: string;
  title: string;
  reason: string;
  expected_impact: string;
  confidence: number;
  owner: string;
  automation_possible: boolean;
  vertical: "campaigns" | "customers" | "operations";
  evidence?: Record<string, unknown>;
  draft_channel?: string | null;
  draft_subject?: string | null;
  draft_body?: string | null;
  _localStatus?: "pending" | "executed" | "dismissed";
};

type ActionsResponse = {
  compute_batch_id: string;
  traffic_multiplier: number;
  actions: Action[];
  meta: Record<string, unknown>;
};

type BulkCluster = {
  cluster_id: string;
  message_template: string;
  count: number;
  ticket_ids: string[];
  customer_ids: string[];
  order_ids: string[];
  channels: string[];
  primary_channel: string;
  includes_vip: boolean;
  vip_count: number;
  _localStatus?: "pending" | "sent";
};

const VERTICAL_LABEL: Record<Action["vertical"], string> = {
  campaigns: "Campañas",
  customers: "Clientes",
  operations: "Operaciones",
};

const VERTICAL_ACCENT: Record<Action["vertical"], string> = {
  campaigns: "bg-scf-burgundy",
  customers: "bg-scf-navy",
  operations: "bg-scf-olive",
};

const OWNER_LABEL: Record<string, string> = {
  marketing: "Marketing",
  "customer-care": "Atención al cliente",
  operations: "Operaciones",
};

type Tab = "campaigns" | "customers" | "operations";

const TAB_CONFIG: Record<Tab, { label: string; subtitle: string }> = {
  campaigns: { label: "Campañas & Coste", subtitle: "Proteger margen y stock" },
  customers: { label: "Soporte & Clientes", subtitle: "VIPs, tickets y comms HITL" },
  operations: { label: "Operativa & Logística", subtitle: "Fulfillment y envíos" },
};

// ────────────────────────────────────────────────
// Page
// ────────────────────────────────────────────────
export default function DashboardPage() {
  const [kpis, setKpis] = React.useState<Kpis | null>(null);
  const [actions, setActions] = React.useState<Action[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [recomputing, setRecomputing] = React.useState<"none" | "full">("none");
  const [batchId, setBatchId] = React.useState<string | null>(null);
  const [meta, setMeta] = React.useState<Record<string, unknown>>({});
  const [lastError, setLastError] = React.useState<string | null>(null);
  const [modalAction, setModalAction] = React.useState<Action | null>(null);
  const [activeTab, setActiveTab] = React.useState<Tab>("campaigns");
  const [bulkClusters, setBulkClusters] = React.useState<BulkCluster[]>([]);
  const [bulkModal, setBulkModal] = React.useState<BulkCluster | null>(null);

  // Conteo de cards por vertical (mantiene el rank global)
  const counts = React.useMemo(() => {
    const c: Record<Tab, number> = { campaigns: 0, customers: 0, operations: 0 };
    for (const a of actions) {
      if (a._localStatus === "dismissed") continue;
      c[a.vertical] = (c[a.vertical] ?? 0) + 1;
    }
    return c;
  }, [actions]);

  const filteredActions = React.useMemo(
    () => actions.filter((a) => a.vertical === activeTab),
    [actions, activeTab]
  );

  // Auto-saltar a la primera tab con cards si la activa está vacía
  React.useEffect(() => {
    if (counts[activeTab] === 0 && actions.length > 0) {
      const next = (Object.keys(counts) as Tab[]).find((t) => counts[t] > 0);
      if (next) setActiveTab(next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actions]);

  React.useEffect(() => {
    void loadInitial();
  }, []);

  async function loadInitial() {
    setLoading(true);
    try {
      const [kRes, aRes, bRes] = await Promise.all([
        fetch(`${AGENT_URL}/ops/kpis`, { cache: "no-store" }),
        fetch(`${AGENT_URL}/ops/actions`, { cache: "no-store" }),
        fetch(`${AGENT_URL}/ops/bulk-clusters`, { cache: "no-store" }),
      ]);
      const kData = (await kRes.json()) as Kpis;
      const aData = (await aRes.json()) as ActionsResponse;
      const bData = (await bRes.json()) as { clusters: BulkCluster[] };
      setKpis(kData);
      setActions(aData.actions ?? []);
      setBatchId(aData.compute_batch_id ?? null);
      setMeta(aData.meta ?? {});
      setBulkClusters(bData.clusters ?? []);
    } catch (e) {
      setLastError(e instanceof Error ? e.message : "Error cargando datos");
    } finally {
      setLoading(false);
    }
  }

  async function recompute() {
    setRecomputing("full");
    setLastError(null);
    const t0 = performance.now();
    try {
      const res = await fetch(`${AGENT_URL}/ops/recompute`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ traffic_multiplier: 1.0, with_drafts: false }),
      });
      const data = (await res.json()) as ActionsResponse;
      setActions(data.actions ?? []);
      setBatchId(data.compute_batch_id ?? null);
      setMeta(data.meta ?? {});
      const [k, b] = await Promise.all([
        fetch(`${AGENT_URL}/ops/kpis`, { cache: "no-store" }).then((r) => r.json()),
        fetch(`${AGENT_URL}/ops/bulk-clusters`, { cache: "no-store" }).then((r) => r.json()),
      ]);
      setKpis(k);
      setBulkClusters(b.clusters ?? []);
      const ms = Math.round(performance.now() - t0);
      pushMetric({ stage: "AGENT", label: "recompute", ms, ok: true });
    } catch (e) {
      setLastError(e instanceof Error ? e.message : "Error en recompute");
    } finally {
      setRecomputing("none");
    }
  }

  async function executeAction(idx: number) {
    const a = actions[idx];
    // Acciones de comms → abrir modal HITL (email o IG según canal)
    if (COMMS_ACTIONS.has(a.action_type)) {
      setModalAction(a);
      return;
    }
    // Resto → ejecutar directo
    setActions((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], _localStatus: "executed" };
      return next;
    });
    if (a.id) {
      try {
        await fetch(`${AGENT_URL}/ops/actions/${a.id}/execute`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ decided_by: "humano" }),
        });
      } catch (e) {
        console.error(e);
      }
    }
    pushMetric({ stage: "AGENT", label: `execute ${a.action_type}`, ms: 0, ok: true });
  }

  function onModalExecuted(actionId: string) {
    setActions((prev) =>
      prev.map((a) => (a.id === actionId ? { ...a, _localStatus: "executed" as const } : a))
    );
    setModalAction(null);
    pushMetric({ stage: "AGENT", label: `execute (HITL approved)`, ms: 0, ok: true });
  }

  function onBulkSent(clusterId: string) {
    setBulkClusters((prev) =>
      prev.map((c) => (c.cluster_id === clusterId ? { ...c, _localStatus: "sent" as const } : c))
    );
    setBulkModal(null);
    pushMetric({ stage: "AGENT", label: "bulk message sent", ms: 0, ok: true });
  }

  async function dismissAction(idx: number) {
    const a = actions[idx];
    setActions((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], _localStatus: "dismissed" };
      return next;
    });
    if (a.id) {
      try {
        await fetch(`${AGENT_URL}/ops/actions/${a.id}/dismiss`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ decided_by: "humano" }),
        });
      } catch (e) {
        console.error(e);
      }
    }
  }

  return (
    <main>
      <section className="border-b border-border">
        <div className="container py-8">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="scf-eyebrow">Operations · Drop control</p>
              <h1 className="scf-display mt-2 text-4xl md:text-5xl">AI Ops Tower</h1>
              <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
                Acciones priorizadas en vivo durante el lanzamiento. El motor cruza inventario,
                campañas, tickets y clientes para devolver lo que el equipo debe ejecutar ahora.
              </p>
            </div>
            <div className="flex flex-col items-end gap-2">
              <button
                onClick={() => recompute()}
                disabled={recomputing !== "none"}
                className={cn(
                  "inline-flex h-10 items-center gap-2 border border-foreground bg-foreground px-5 text-xs font-medium uppercase tracking-upper text-background transition-colors duration-scf ease-scf",
                  "hover:bg-background hover:text-foreground",
                  recomputing !== "none" && "opacity-60 cursor-not-allowed"
                )}
              >
                {recomputing === "full" ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Razonando…
                  </>
                ) : (
                  <>
                    <RefreshCw className="h-3.5 w-3.5" />
                    Recompute
                  </>
                )}
              </button>
              {batchId && (
                <span className="font-mono text-[10px] uppercase tracking-eyebrow text-muted-foreground">
                  batch {batchId.slice(-8)}
                  {typeof meta.total_ms === "number" && ` · ${formatMs(meta.total_ms as number)}`}
                </span>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Tabs por vertical */}
      <section className="sticky top-[5.75rem] z-20 border-b border-border bg-background">
        <div className="container flex items-stretch">
          {(Object.keys(TAB_CONFIG) as Tab[]).map((t) => {
            const cfg = TAB_CONFIG[t];
            const isActive = activeTab === t;
            const count = counts[t];
            return (
              <button
                key={t}
                onClick={() => setActiveTab(t)}
                className={cn(
                  "group relative flex flex-1 flex-col items-start gap-0.5 border-r border-border px-5 py-4 text-left transition-colors duration-scf",
                  "last:border-r-0",
                  isActive ? "bg-foreground text-background" : "bg-background text-foreground hover:bg-muted/40"
                )}
              >
                <div className="flex items-center gap-2">
                  <span className="font-display text-base font-semibold uppercase tracking-upper">
                    {cfg.label}
                  </span>
                  <span
                    className={cn(
                      "inline-flex h-5 min-w-5 items-center justify-center px-1.5 text-[10px] font-mono",
                      isActive ? "bg-background text-foreground" : "bg-muted text-muted-foreground"
                    )}
                  >
                    {count}
                  </span>
                </div>
                <span
                  className={cn(
                    "text-[10px] uppercase tracking-eyebrow",
                    isActive ? "text-background/70" : "text-muted-foreground"
                  )}
                >
                  {cfg.subtitle}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* KPIs filtrados por tab */}
      <section className="border-b border-border">
        <div className="container grid grid-cols-2 gap-[2px] py-0 lg:grid-cols-3">
          {activeTab === "campaigns" && kpis && (
            <>
              <KpiCard
                icon={AlertTriangle}
                label="SKUs en rotura"
                value={`${kpis.skus_at_risk}`}
                sub={kpis.skus_at_risk > 0 ? "stock < 10 unidades" : ""}
                tone={kpis.skus_at_risk > 0 ? "destructive" : undefined}
              />
              <KpiCard
                icon={Coins}
                label="Budget en riesgo"
                value={`${kpis.budget_at_risk_eur.toLocaleString("es-ES")}€`}
                sub="campañas a SKU sin stock"
                tone={kpis.budget_at_risk_eur > 0 ? "destructive" : undefined}
              />
              <KpiCard
                icon={Truck}
                label="Envíos en riesgo"
                value={`${kpis.shipping_in_risk}`}
                sub={`de ${kpis.shipping_enriched} consultados vía API`}
                tone={kpis.shipping_in_risk > 0 ? "warning" : undefined}
              />
            </>
          )}
          {activeTab === "customers" && kpis && (
            <>
              <KpiCard
                icon={Inbox}
                label="Tickets abiertos"
                value={`${kpis.tickets_open}`}
                sub={`${kpis.tickets_urgent} urgentes`}
                tone={kpis.tickets_urgent > 5 ? "warning" : undefined}
              />
              <KpiCard
                icon={AlertTriangle}
                label="VIPs en riesgo"
                value={`${kpis.vips_at_risk}`}
                sub="con ticket abierto + sentiment"
                tone={kpis.vips_at_risk > 0 ? "destructive" : undefined}
              />
              <KpiCard
                icon={Truck}
                label="Pedidos a contactar"
                value={`${kpis.shipping_in_risk}`}
                sub="con delay risk alto o exception"
                tone={kpis.shipping_in_risk > 0 ? "warning" : undefined}
              />
            </>
          )}
          {activeTab === "operations" && kpis && (
            <>
              <KpiCard
                icon={ShoppingBag}
                label="Pedidos activos"
                value={`${kpis.orders_active}`}
                sub={`de ${kpis.orders_total} totales`}
              />
              <KpiCard
                icon={Truck}
                label="Envíos en riesgo"
                value={`${kpis.shipping_in_risk}`}
                sub={`exception · delayed · manual review`}
                tone={kpis.shipping_in_risk > 0 ? "destructive" : undefined}
              />
              <KpiCard
                icon={AlertTriangle}
                label="Pedidos enriquecidos"
                value={`${kpis.shipping_enriched}`}
                sub="consultados vía Shipping API"
              />
            </>
          )}
        </div>
      </section>

      {/* Acciones del tab activo */}
      <section>
        <div className="container py-6">
          <div className="mb-5 flex items-baseline justify-between">
            <div>
              <p className="scf-eyebrow">Acciones priorizadas · {TAB_CONFIG[activeTab].label}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Mostrando {filteredActions.length} de las 10 acciones globales priorizadas. El rank se mantiene global.
              </p>
            </div>
            <p className="scf-eyebrow text-muted-foreground">
              {Object.keys((meta.by_signal as object) || {}).length} señales activas
            </p>
          </div>

          {lastError && (
            <Card className="mb-4 border-destructive/40">
              <CardContent className="py-3 text-sm">
                <Badge variant="destructive" className="mr-2">Error</Badge>
                {lastError}
              </CardContent>
            </Card>
          )}

          {loading || recomputing !== "none" ? (
            <div className="grid grid-cols-1 gap-[2px] lg:grid-cols-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-32 w-full" />
              ))}
            </div>
          ) : activeTab === "customers" ? (
            <CustomersTabContent
              filteredActions={filteredActions}
              actions={actions}
              executeAction={executeAction}
              dismissAction={dismissAction}
              bulkClusters={bulkClusters}
              onOpenBulk={(c) => setBulkModal(c)}
            />
          ) : filteredActions.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center">
                <p className="scf-eyebrow text-muted-foreground">Vertical en monitoreo</p>
                <p className="mt-2 text-sm">
                  Sin acciones críticas en {TAB_CONFIG[activeTab].label.toLowerCase()} ahora mismo.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-[2px] lg:grid-cols-2">
              {filteredActions.map((a) => {
                const i = actions.findIndex((x) => x === a);
                return (
                  <ActionCard
                    key={`${a.rank}-${a.target_id}-${i}`}
                    action={a}
                    index={i}
                    onExecute={() => executeAction(i)}
                    onDismiss={() => dismissAction(i)}
                  />
                );
              })}
            </div>
          )}
        </div>
      </section>

      <HitlModal
        action={modalAction}
        onClose={() => setModalAction(null)}
        onExecuted={onModalExecuted}
      />

      <BulkModal
        cluster={bulkModal}
        onClose={() => setBulkModal(null)}
        onSent={onBulkSent}
      />
    </main>
  );
}

// ────────────────────────────────────────────────
// CustomersTabContent — sub-grupos VIP / regulares + sección bulk
// ────────────────────────────────────────────────
function CustomersTabContent({
  filteredActions,
  actions,
  executeAction,
  dismissAction,
  bulkClusters,
  onOpenBulk,
}: {
  filteredActions: Action[];
  actions: Action[];
  executeAction: (idx: number) => void;
  dismissAction: (idx: number) => void;
  bulkClusters: BulkCluster[];
  onOpenBulk: (c: BulkCluster) => void;
}) {
  const vipActions = filteredActions.filter((a) => a.evidence?.is_vip === true);
  const regularActions = filteredActions.filter((a) => a.evidence?.is_vip !== true);

  return (
    <div className="space-y-8">
      {/* VIPs */}
      {vipActions.length > 0 && (
        <div>
          <div className="mb-3 flex items-center gap-2">
            <Crown className="h-4 w-4 text-foreground" />
            <p className="scf-eyebrow text-foreground">VIPs · prioridad alta</p>
            <span className="font-mono text-[10px] text-muted-foreground">{vipActions.length}</span>
          </div>
          <div className="grid grid-cols-1 gap-[2px] lg:grid-cols-2">
            {vipActions.map((a) => {
              const i = actions.findIndex((x) => x === a);
              return (
                <ActionCard
                  key={`vip-${a.rank}-${a.target_id}-${i}`}
                  action={a}
                  index={i}
                  onExecute={() => executeAction(i)}
                  onDismiss={() => dismissAction(i)}
                />
              );
            })}
          </div>
        </div>
      )}

      {/* Regulares */}
      {regularActions.length > 0 && (
        <div>
          <div className="mb-3 flex items-center gap-2">
            <Users className="h-4 w-4 text-muted-foreground" />
            <p className="scf-eyebrow">Clientes regulares</p>
            <span className="font-mono text-[10px] text-muted-foreground">{regularActions.length}</span>
          </div>
          <div className="grid grid-cols-1 gap-[2px] lg:grid-cols-2">
            {regularActions.map((a) => {
              const i = actions.findIndex((x) => x === a);
              return (
                <ActionCard
                  key={`reg-${a.rank}-${a.target_id}-${i}`}
                  action={a}
                  index={i}
                  onExecute={() => executeAction(i)}
                  onDismiss={() => dismissAction(i)}
                />
              );
            })}
          </div>
        </div>
      )}

      {filteredActions.length === 0 && (
        <Card>
          <CardContent className="py-8 text-center">
            <p className="scf-eyebrow text-muted-foreground">Sin acciones individuales</p>
            <p className="mt-2 text-sm">No hay clientes que requieran contacto individual ahora mismo.</p>
          </CardContent>
        </Card>
      )}

      {/* Sección Bulk */}
      {bulkClusters.length > 0 && (
        <div className="border-t border-border pt-6">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MessagesSquare className="h-4 w-4 text-foreground" />
              <p className="scf-eyebrow text-foreground">Mensajes bulk sugeridos</p>
              <span className="font-mono text-[10px] text-muted-foreground">{bulkClusters.length}</span>
            </div>
            <p className="text-[10px] uppercase tracking-eyebrow text-muted-foreground">
              {bulkClusters.reduce((s, c) => s + c.count, 0)} clientes agrupados ·{" "}
              {bulkClusters.length} aprobaciones humanas
            </p>
          </div>
          <p className="mb-4 max-w-2xl text-xs text-muted-foreground">
            Clientes que escribieron lo mismo. En lugar de N conversaciones individuales, una sola
            decisión humana cubre a todos.
          </p>
          <div className="grid grid-cols-1 gap-[2px]">
            {bulkClusters.map((c) => (
              <BulkClusterCard key={c.cluster_id} cluster={c} onOpen={() => onOpenBulk(c)} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ────────────────────────────────────────────────
// BulkClusterCard
// ────────────────────────────────────────────────
function BulkClusterCard({ cluster, onOpen }: { cluster: BulkCluster; onOpen: () => void }) {
  const sent = cluster._localStatus === "sent";
  return (
    <div
      className={cn(
        "flex items-stretch border border-border bg-card transition-colors duration-scf",
        !sent && "hover:bg-muted/40",
        sent && "opacity-50"
      )}
    >
      <div className="flex w-16 shrink-0 items-center justify-center bg-foreground text-background">
        <div className="flex flex-col items-center">
          <span className="font-display text-2xl font-bold leading-none">{cluster.count}</span>
          <span className="text-[9px] uppercase tracking-eyebrow opacity-70">cust.</span>
        </div>
      </div>
      <div className="flex flex-1 items-center gap-4 p-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{cluster.primary_channel}</Badge>
            {cluster.includes_vip && (
              <Badge variant="solid">
                <Crown className="mr-1 h-2.5 w-2.5" />
                {cluster.vip_count} VIP
              </Badge>
            )}
            <span className="font-mono text-[10px] uppercase tracking-eyebrow text-muted-foreground">
              {cluster.cluster_id}
            </span>
          </div>
          <p className="mt-1 truncate text-sm italic">«{cluster.message_template}»</p>
        </div>
        {sent ? (
          <Badge variant="success">✓ Enviado a {cluster.count}</Badge>
        ) : (
          <button
            onClick={onOpen}
            className="inline-flex h-9 items-center gap-1.5 border border-foreground bg-foreground px-3 text-[11px] font-medium uppercase tracking-upper text-background transition-colors duration-scf hover:bg-background hover:text-foreground"
          >
            <Send className="h-3 w-3" />
            Generar borrador
          </button>
        )}
      </div>
    </div>
  );
}

// ────────────────────────────────────────────────
// BulkModal
// ────────────────────────────────────────────────
function BulkModal({
  cluster,
  onClose,
  onSent,
}: {
  cluster: BulkCluster | null;
  onClose: () => void;
  onSent: (id: string) => void;
}) {
  const [draft, setDraft] = React.useState<{ body: string; subject?: string | null } | null>(null);
  const [generating, setGenerating] = React.useState(false);
  const [sending, setSending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!cluster) {
      setDraft(null);
      setError(null);
      return;
    }
    void generate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cluster?.cluster_id]);

  async function generate() {
    if (!cluster) return;
    setGenerating(true);
    setError(null);
    try {
      const res = await fetch(`${AGENT_URL}/ops/bulk/${cluster.cluster_id}/draft`, {
        method: "POST",
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error ?? "no se pudo generar");
      setDraft({ body: data.body ?? "", subject: data.subject });
    } catch (e) {
      setError(e instanceof Error ? e.message : "error generando draft");
    } finally {
      setGenerating(false);
    }
  }

  async function send() {
    if (!cluster || !draft) return;
    setSending(true);
    try {
      await fetch(`${AGENT_URL}/ops/bulk/${cluster.cluster_id}/send`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body: draft.body, decided_by: "humano" }),
      });
      onSent(cluster.cluster_id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "error enviando");
    } finally {
      setSending(false);
    }
  }

  if (!cluster) return null;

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
            <MessagesSquare className="h-4 w-4" />
            <span className="text-[11px] uppercase tracking-eyebrow">
              HITL · Mensaje masivo · {cluster.primary_channel}
            </span>
          </div>
          <button onClick={onClose} aria-label="Cerrar">
            <X className="h-4 w-4 text-background/70 hover:text-background" />
          </button>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-3 gap-[2px] border-b border-border bg-muted/30">
          <div className="bg-background p-4">
            <p className="scf-eyebrow">Destinatarios</p>
            <p className="mt-1 font-display text-2xl font-bold">{cluster.count}</p>
          </div>
          <div className="bg-background p-4">
            <p className="scf-eyebrow">Incluye VIP</p>
            <p className="mt-1 font-display text-2xl font-bold">
              {cluster.vip_count > 0 ? `${cluster.vip_count} VIP` : "—"}
            </p>
          </div>
          <div className="bg-background p-4">
            <p className="scf-eyebrow">Tickets resueltos en 1 click</p>
            <p className="mt-1 font-display text-2xl font-bold">{cluster.ticket_ids.length}</p>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          <div className="mb-4 border-l-2 border-border pl-3">
            <p className="scf-eyebrow mb-1">Mensaje original repetido por {cluster.count} clientes</p>
            <p className="text-sm italic text-muted-foreground">«{cluster.message_template}»</p>
          </div>

          <p className="scf-eyebrow mb-2">Borrador único para todos</p>

          {generating ? (
            <div className="flex items-center justify-center gap-2 py-12 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              <p className="scf-eyebrow">Generando borrador con Gemini…</p>
            </div>
          ) : error ? (
            <div className="rounded border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
              {error}{" "}
              <button onClick={generate} className="underline">
                Reintentar
              </button>
            </div>
          ) : draft ? (
            <textarea
              value={draft.body}
              onChange={(e) => setDraft({ ...draft, body: e.target.value })}
              rows={Math.max(8, draft.body.split("\n").length + 2)}
              className="w-full resize-none border border-border bg-background p-3 text-sm leading-relaxed focus:outline-none focus:ring-1 focus:ring-foreground"
            />
          ) : null}

          {/* Recipients preview */}
          <div className="mt-4">
            <p className="scf-eyebrow mb-2">Destinatarios ({cluster.customer_ids.length})</p>
            <div className="flex flex-wrap gap-1">
              {cluster.customer_ids.slice(0, 12).map((cid) => (
                <span key={cid} className="border border-border px-2 py-0.5 font-mono text-[10px]">
                  {cid}
                </span>
              ))}
              {cluster.customer_ids.length > 12 && (
                <span className="border border-border px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
                  +{cluster.customer_ids.length - 12} más
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-border bg-card px-5 py-3">
          <p className="text-[11px] uppercase tracking-eyebrow text-muted-foreground">
            1 click → {cluster.count} clientes contactados · {cluster.ticket_ids.length} tickets cerrados
          </p>
          <button
            onClick={send}
            disabled={!draft || sending}
            className={cn(
              "inline-flex h-10 items-center gap-2 border border-foreground bg-foreground px-5 text-xs font-medium uppercase tracking-upper text-background transition-colors duration-scf",
              "hover:bg-background hover:text-foreground disabled:opacity-60"
            )}
          >
            {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            Enviar a {cluster.count}
          </button>
        </div>
      </div>
    </div>
  );
}

function KpiCard({
  icon: Icon,
  label,
  value,
  sub,
  tone,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  sub?: string;
  tone?: "warning" | "destructive";
}) {
  return (
    <div
      className={cn(
        "border border-border bg-card p-5",
        tone === "destructive" && "border-l-[3px] border-l-destructive",
        tone === "warning" && "border-l-[3px] border-l-scf-mustard"
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="scf-eyebrow">{label}</span>
        <Icon className="h-3.5 w-3.5 text-muted-foreground" />
      </div>
      <div className="mt-3 font-display text-4xl font-semibold tracking-tight">{value}</div>
      {sub && <div className="mt-1 text-[11px] uppercase tracking-eyebrow text-muted-foreground">{sub}</div>}
    </div>
  );
}

function ActionCard({
  action,
  index,
  onExecute,
  onDismiss,
}: {
  action: Action;
  index: number;
  onExecute: () => void;
  onDismiss: () => void;
}) {
  const status = action._localStatus ?? "pending";
  const isResolved = status !== "pending";
  const isComms = ["contact_proactive", "escalate_ticket", "proactive_comms"].includes(action.action_type);

  return (
    <div
      className={cn(
        "group relative flex flex-col border border-border bg-card transition-colors duration-scf ease-scf animate-fade-in",
        !isResolved && "hover:bg-muted/40",
        status === "executed" && "opacity-60",
        status === "dismissed" && "opacity-30"
      )}
      style={{ animationDelay: `${Math.min(index * 40, 400)}ms`, animationFillMode: "both" }}
    >
      <div className="flex items-stretch">
        <div
          className={cn(
            "flex w-20 shrink-0 items-center justify-center text-white",
            VERTICAL_ACCENT[action.vertical]
          )}
        >
          <span className="font-display text-5xl font-bold">{action.rank}</span>
        </div>

        <div className="flex flex-1 flex-col p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">{VERTICAL_LABEL[action.vertical]}</Badge>
                <Badge variant="default">{action.action_type}</Badge>
                <span className="font-mono text-[10px] uppercase tracking-eyebrow text-muted-foreground">
                  {action.target_id}
                </span>
              </div>
              <h3 className="mt-2 font-semibold leading-tight">{action.title}</h3>
            </div>
            <ConfidenceBar value={action.confidence} />
          </div>

          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{action.reason}</p>

          {/* Shipping enrichment badge */}
          {action.evidence?.shipping_status ? (
            <ShippingPill
              status={action.evidence.shipping_status as string}
              delayRisk={action.evidence.delay_risk as number | undefined}
              eta={action.evidence.estimated_delivery_date as string | undefined}
              reason={action.evidence.delay_reason as string | undefined}
            />
          ) : null}

          {action.expected_impact && (
            <p className="mt-2 text-xs uppercase tracking-eyebrow text-foreground">
              Impacto:{" "}
              <span className="normal-case tracking-normal text-muted-foreground">
                {action.expected_impact}
              </span>
            </p>
          )}

          <div className="mt-4 flex items-center justify-between gap-3">
            <span className="text-[11px] uppercase tracking-eyebrow text-muted-foreground">
              {OWNER_LABEL[action.owner] ?? action.owner}
              {action.automation_possible && " · Auto"}
              {action.draft_body && " · Draft listo"}
            </span>

            {isResolved ? (
              <Badge variant={status === "executed" ? "success" : "outline"}>
                {status === "executed" ? "✓ Ejecutada" : "✕ Descartada"}
              </Badge>
            ) : (
              <div className="flex items-center gap-1">
                <button
                  onClick={onExecute}
                  className="inline-flex h-8 items-center gap-1.5 border border-foreground bg-foreground px-3 text-[11px] font-medium uppercase tracking-upper text-background transition-colors duration-scf hover:bg-background hover:text-foreground"
                >
                  <Check className="h-3 w-3" />
                  {isComms ? "Revisar y enviar" : "Ejecutar"}
                </button>
                <button
                  onClick={onDismiss}
                  className="inline-flex h-8 items-center gap-1.5 border border-border bg-transparent px-3 text-[11px] font-medium uppercase tracking-upper text-muted-foreground transition-colors duration-scf hover:bg-muted hover:text-foreground"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function ShippingPill({
  status,
  delayRisk,
  eta,
  reason,
}: {
  status: string;
  delayRisk?: number;
  eta?: string;
  reason?: string;
}) {
  const isHard = ["lost", "exception", "returned_to_sender"].includes(status);
  const isDelayed = status === "delayed" || (typeof delayRisk === "number" && delayRisk >= 0.6);
  const isDelivered = status === "delivered";

  const bg = isHard
    ? "bg-destructive/10 text-destructive border-destructive/40"
    : isDelayed
    ? "bg-scf-mustard/10 text-scf-mustard border-scf-mustard/40"
    : isDelivered
    ? "bg-success/10 text-success border-success/40"
    : "bg-muted text-muted-foreground border-border";

  return (
    <div className={cn("mt-3 inline-flex items-center gap-2 border px-2 py-1 text-[10px] uppercase tracking-eyebrow", bg)}>
      <Truck className="h-3 w-3" />
      <span className="font-mono">{status}</span>
      {typeof delayRisk === "number" && delayRisk > 0.05 && (
        <>
          <span className="opacity-50">·</span>
          <span>delay {Math.round(delayRisk * 100)}%</span>
        </>
      )}
      {reason && reason !== "null" && (
        <>
          <span className="opacity-50">·</span>
          <span className="normal-case tracking-normal">{reason.replace(/_/g, " ")}</span>
        </>
      )}
      {eta && (
        <>
          <span className="opacity-50">·</span>
          <span>ETA {eta}</span>
        </>
      )}
    </div>
  );
}

function ConfidenceBar({ value }: { value: number }) {
  const pct = Math.round(value * 100);
  return (
    <div className="flex flex-col items-end gap-1">
      <span className="font-mono text-[10px] uppercase tracking-eyebrow text-muted-foreground">
        {pct}% conf.
      </span>
      <div className="h-1 w-16 bg-border">
        <div className="h-full bg-foreground" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
