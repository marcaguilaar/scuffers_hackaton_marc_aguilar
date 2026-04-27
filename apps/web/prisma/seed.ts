/**
 * Seed mínimo para el primer arranque. La fase 6 reemplaza esto
 * con datos scrapeados de scuffers.com.
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  // KPI snapshot de hoy con valores 0 para que la dashboard no se rompa
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  await prisma.kpiSnapshot.upsert({
    where: { fecha: today },
    create: {
      fecha: today,
      pedidosTotal: 0,
      ingresos: 0,
      ticketMedio: 0,
    },
    update: {},
  });

  console.log("✓ Seed mínimo aplicado. Para datos completos: Phase 6.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
