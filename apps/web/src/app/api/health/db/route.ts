import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * SELECT 1 contra Postgres + count rápido de tablas conocidas
 * para confirmar que el schema está aplicado.
 */
export async function GET() {
  const t0 = performance.now();

  try {
    await prisma.$queryRaw`SELECT 1`;
    let tableCount: number | null = null;
    try {
      const rows = await prisma.$queryRaw<Array<{ count: bigint }>>`
        SELECT count(*)::bigint as count
        FROM information_schema.tables
        WHERE table_schema = 'public'
      `;
      tableCount = Number(rows[0]?.count ?? 0);
    } catch {
      // schema aún sin migrar — no bloqueante
    }

    return NextResponse.json({
      status: "ok",
      message: tableCount === null ? "conectado" : `conectado · ${tableCount} tablas`,
      latencyMs: Math.round(performance.now() - t0),
      detail: { tables: tableCount },
    });
  } catch (e) {
    return NextResponse.json({
      status: "fail",
      message: e instanceof Error ? e.message.split("\n")[0] : "DB error",
      latencyMs: Math.round(performance.now() - t0),
    });
  }
}
