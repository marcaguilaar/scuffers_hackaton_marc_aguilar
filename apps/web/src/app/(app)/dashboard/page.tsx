import { prisma } from "@/lib/prisma";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { TrendingUp, Inbox, Star, ShoppingBag, Users, AlertCircle } from "lucide-react";

export const dynamic = "force-dynamic";

async function loadKpis() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const [snapshot, pedidosCount, vipCount, incidenciasNuevas, hitlPendientes, resenasNeg, influencers] =
    await Promise.all([
      prisma.kpiSnapshot.findFirst({ orderBy: { fecha: "desc" } }),
      prisma.pedido.count(),
      prisma.cliente.count({ where: { esVip: true } }),
      prisma.incidencia.count({ where: { estado: "NUEVA" } }),
      prisma.incidencia.count({ where: { requiereAprobacion: true, aprobadoAt: null } }),
      prisma.resena.count({ where: { OR: [{ estrellas: { lte: 2 } }, { estado: "NUEVA" }] } }),
      prisma.influencer.count(),
    ]);

  return { snapshot, pedidosCount, vipCount, incidenciasNuevas, hitlPendientes, resenasNeg, influencers };
}

export default async function DashboardPage() {
  const k = await loadKpis();
  const ingresos = k.snapshot?.ingresos ? Number(k.snapshot.ingresos) : 0;
  const ticket = k.snapshot?.ticketMedio ? Number(k.snapshot.ticketMedio) : 0;

  const cards = [
    { label: "Pedidos", value: k.pedidosCount, icon: ShoppingBag, sub: `${k.vipCount} VIP` },
    { label: "Ingresos hoy", value: `${ingresos.toLocaleString("es-ES")}€`, icon: TrendingUp, sub: `Ticket medio ${ticket.toFixed(0)}€` },
    { label: "Incidencias nuevas", value: k.incidenciasNuevas, icon: Inbox, sub: `${k.hitlPendientes} esperan aprobación` },
    { label: "Reseñas negativas", value: k.resenasNeg, icon: Star, sub: "rating ≤ 2 o sin responder" },
    { label: "Influencers", value: k.influencers, icon: Users, sub: "en la base" },
    { label: "HITL pendientes", value: k.hitlPendientes, icon: AlertCircle, sub: "acciones que requieren humano" },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <p className="text-xs uppercase tracking-wider text-muted-foreground">Operaciones</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">Dashboard</h1>
        <p className="mt-1 text-sm text-muted-foreground">Resumen de hoy. Datos en vivo desde Postgres.</p>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <Card key={c.label}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm text-muted-foreground">{c.label}</CardTitle>
                <Icon className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-semibold tracking-tight">{c.value}</div>
                <p className="mt-1 text-xs text-muted-foreground">{c.sub}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {k.pedidosCount === 0 && (
        <Card>
          <CardContent className="py-6 text-sm text-muted-foreground">
            <Badge variant="warning" className="mr-2">Datos pendientes</Badge>
            La DB está vacía. Lanza el seed de Phase 6 para cargar datos creíbles desde scuffers.com.
          </CardContent>
        </Card>
      )}
    </div>
  );
}
