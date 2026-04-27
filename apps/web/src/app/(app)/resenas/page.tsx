import { prisma } from "@/lib/prisma";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Star } from "lucide-react";
import { generarDraftResena, aprobarResena, ignorarResena } from "./actions";

export const dynamic = "force-dynamic";

async function loadResenas() {
  const [pendientes, publicadas] = await Promise.all([
    prisma.resena.findMany({
      where: { estado: { in: ["NUEVA", "DRAFT_GENERADO", "PENDIENTE_APROBACION"] } },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    prisma.resena.findMany({
      where: { estado: { in: ["PUBLICADA", "IGNORADA"] } },
      orderBy: { aprobadoAt: "desc" },
      take: 10,
    }),
  ]);
  return { pendientes, publicadas };
}

function Stars({ n }: { n: number | null }) {
  if (n === null) return <Badge variant="outline">sin rating</Badge>;
  return (
    <div className="flex items-center gap-0.5">
      {Array.from({ length: 5 }).map((_, i) => (
        <Star
          key={i}
          className={i < n ? "h-3.5 w-3.5 fill-yellow-400 text-yellow-400" : "h-3.5 w-3.5 text-muted-foreground/40"}
        />
      ))}
    </div>
  );
}

export default async function ResenasPage() {
  const { pendientes, publicadas } = await loadResenas();
  const total = pendientes.length + publicadas.length;

  return (
    <div className="space-y-8 animate-fade-in">
      <div>
        <p className="text-xs uppercase tracking-wider text-muted-foreground">Comunidad</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">Reseñas</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Drafts generados por el tool <code className="rounded bg-muted px-1 text-xs">responder_resena</code>.
          Todos requieren aprobación antes de publicar.
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="font-medium">Pendientes · {pendientes.length}</h2>
        {total === 0 ? (
          <EmptyState
            icon={<Star className="h-5 w-5" />}
            title="No hay reseñas en la base"
            description="Carga el seed de Phase 6 (scrapeado de scuffers.com) para ver el flujo de aprobación."
          />
        ) : pendientes.length === 0 ? (
          <EmptyState
            title="Todo respondido"
            description="No quedan reseñas pendientes de aprobación."
          />
        ) : (
          <div className="space-y-3">
            {pendientes.map((r) => (
              <Card key={r.id}>
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <CardTitle className="text-base">@{r.autor}</CardTitle>
                      <p className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                        <Badge variant="outline">{r.fuente}</Badge>
                        <Stars n={r.estrellas} />
                        <span>{new Date(r.createdAt).toLocaleDateString("es-ES")}</span>
                      </p>
                    </div>
                    <Badge variant={r.estado === "DRAFT_GENERADO" ? "warning" : "secondary"}>{r.estado}</Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <blockquote className="border-l-2 border-border pl-3 text-sm italic text-muted-foreground">
                    {r.texto}
                  </blockquote>
                  {r.draftSugerido ? (
                    <form action={aprobarResena.bind(null, r.id)} className="space-y-2">
                      <textarea
                        name="respuesta"
                        defaultValue={r.draftSugerido}
                        rows={4}
                        className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          className="inline-flex items-center rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
                        >
                          Publicar
                        </button>
                        <button
                          type="button"
                          formAction={ignorarResena.bind(null, r.id)}
                          className="inline-flex items-center rounded-md border border-border px-3 py-1.5 text-sm hover:bg-secondary"
                        >
                          Ignorar
                        </button>
                      </div>
                    </form>
                  ) : (
                    <form action={generarDraftResena.bind(null, r.id)}>
                      <button
                        type="submit"
                        className="inline-flex items-center rounded-md border border-border px-3 py-1.5 text-sm hover:bg-secondary"
                      >
                        Generar draft con agente
                      </button>
                    </form>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      {publicadas.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-medium">Cerradas recientes</h2>
          <Card>
            <div className="divide-y divide-border">
              {publicadas.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-sm">
                      <span className="font-medium">@{r.autor}</span>
                      <Stars n={r.estrellas} />
                    </div>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">{r.respuestaHumana ?? r.texto}</p>
                  </div>
                  <Badge variant={r.estado === "PUBLICADA" ? "success" : "secondary"}>{r.estado}</Badge>
                </div>
              ))}
            </div>
          </Card>
        </section>
      )}
    </div>
  );
}
