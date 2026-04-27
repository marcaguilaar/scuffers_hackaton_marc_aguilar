import { prisma } from "@/lib/prisma";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Inbox, AlertCircle } from "lucide-react";
import { aprobarIncidencia, rechazarIncidencia, generarDraft } from "./actions";

export const dynamic = "force-dynamic";

const sevColor: Record<string, "secondary" | "warning" | "destructive"> = {
  BAJA: "secondary",
  MEDIA: "secondary",
  ALTA: "warning",
  CRITICA: "destructive",
};

async function loadData() {
  const [pendientesHitl, recientes] = await Promise.all([
    prisma.incidencia.findMany({
      where: { requiereAprobacion: true, aprobadoAt: null },
      orderBy: { createdAt: "desc" },
      take: 20,
      include: { cliente: true, pedido: true },
    }),
    prisma.incidencia.findMany({
      where: { requiereAprobacion: false },
      orderBy: { createdAt: "desc" },
      take: 30,
      include: { cliente: true },
    }),
  ]);
  return { pendientesHitl, recientes };
}

export default async function IncidenciasPage() {
  const { pendientesHitl, recientes } = await loadData();
  const total = pendientesHitl.length + recientes.length;

  return (
    <div className="space-y-8 animate-fade-in">
      <div>
        <p className="text-xs uppercase tracking-wider text-muted-foreground">Soporte</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">Incidencias</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Cola HITL primero (esperan aprobación humana), después el resto.
        </p>
      </div>

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-yellow-500" />
          <h2 className="font-medium">Cola HITL · {pendientesHitl.length}</h2>
        </div>
        {pendientesHitl.length === 0 ? (
          <EmptyState
            title="Sin pendientes"
            description="Cuando un tool del agente flagee una incidencia para revisión, aparecerá aquí."
          />
        ) : (
          <div className="space-y-3">
            {pendientesHitl.map((inc) => (
              <Card key={inc.id}>
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <CardTitle className="text-base">
                        {inc.cliente?.nombre ?? "Sin cliente"}{" "}
                        {inc.cliente?.esVip && <Badge variant="warning" className="ml-2">VIP</Badge>}
                      </CardTitle>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {inc.canal} · {new Date(inc.createdAt).toLocaleString("es-ES")}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <Badge variant={sevColor[inc.severidad] ?? "secondary"}>{inc.severidad}</Badge>
                      <Badge variant="outline">{inc.categoria}</Badge>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-sm">{inc.mensaje}</p>
                  {inc.draftSugerido && (
                    <div className="rounded-md border border-yellow-500/30 bg-yellow-500/5 p-3">
                      <p className="mb-1 text-xs font-medium text-yellow-700 dark:text-yellow-400">Draft sugerido por el agente</p>
                      <p className="text-sm">{inc.draftSugerido}</p>
                    </div>
                  )}
                  <form action={aprobarIncidencia.bind(null, inc.id)} className="space-y-2">
                    <textarea
                      name="respuesta"
                      defaultValue={inc.draftSugerido ?? ""}
                      rows={3}
                      placeholder="Edita o aprueba el draft tal cual…"
                      className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        className="inline-flex items-center rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
                      >
                        Aprobar y enviar
                      </button>
                      <button
                        type="button"
                        formAction={rechazarIncidencia.bind(null, inc.id)}
                        className="inline-flex items-center rounded-md border border-border px-3 py-1.5 text-sm hover:bg-secondary"
                      >
                        Escalar
                      </button>
                      {!inc.draftSugerido && (
                        <button
                          type="button"
                          formAction={generarDraft.bind(null, inc.id)}
                          className="inline-flex items-center rounded-md border border-border px-3 py-1.5 text-sm hover:bg-secondary"
                        >
                          Generar draft con agente
                        </button>
                      )}
                    </div>
                  </form>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Inbox className="h-4 w-4 text-muted-foreground" />
          <h2 className="font-medium">Recientes · {recientes.length}</h2>
        </div>
        {total === 0 ? (
          <EmptyState
            title="Sin incidencias en la base"
            description="Carga los datos seed de Phase 6 (scrapeados de scuffers.com) para ver el flujo completo."
          />
        ) : (
          <Card>
            <div className="divide-y divide-border">
              {recientes.map((inc) => (
                <div key={inc.id} className="flex items-center justify-between gap-4 p-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium">{inc.cliente?.nombre ?? "—"}</span>
                      <Badge variant="outline" className="text-[10px]">{inc.categoria}</Badge>
                      <Badge variant={sevColor[inc.severidad] ?? "secondary"} className="text-[10px]">{inc.severidad}</Badge>
                    </div>
                    <p className="mt-1 truncate text-xs text-muted-foreground">{inc.mensaje}</p>
                  </div>
                  <span className="text-xs text-muted-foreground">{inc.estado}</span>
                </div>
              ))}
            </div>
          </Card>
        )}
      </section>
    </div>
  );
}
