/**
 * Import del dataset del reto Scuffers AI Ops Control Tower.
 * Lee los 6 CSVs del directorio indicado por SCUFFERS_CSV_DIR
 * (o usa un fallback local razonable) y hace
 * upsert en las tablas Customer, Order, OrderItem, Inventory, Campaign, Ticket.
 *
 * Idempotente: se puede correr varias veces.
 *
 * Run:  npx tsx prisma/import_csvs.ts
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { parse } from "csv-parse/sync";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function resolveCsvDir() {
  const fromEnv = process.env.SCUFFERS_CSV_DIR;
  const candidates = [
    fromEnv,
    path.resolve(process.cwd(), "prisma/data/csvs"),
    path.resolve(process.cwd(), "apps/web/prisma/data/csvs"),
    "/Users/marcaguilar/Downloads/candidate_csvs",
  ].filter((value): value is string => Boolean(value));

  const csvDir = candidates.find((candidate) => fs.existsSync(candidate));
  if (!csvDir) {
    throw new Error(
      [
        "No encuentro el dataset CSV.",
        "Define SCUFFERS_CSV_DIR con la carpeta que contiene customers.csv, orders.csv, order_items.csv, inventory.csv, campaigns.csv y support_tickets.csv.",
        `Candidatas probadas: ${candidates.join(", ")}`,
      ].join(" "),
    );
  }
  return csvDir;
}

const CSV_DIR = resolveCsvDir();

function readCsv<T = Record<string, string>>(file: string): T[] {
  const raw = fs.readFileSync(path.join(CSV_DIR, file), "utf-8");
  return parse(raw, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
  }) as T[];
}

/**
 * Parsea un número desde un CSV "sucio". Tolera:
 *   - símbolos de moneda (€ $ £ USD EUR)
 *   - separador decimal coma o punto
 *   - separadores de miles
 *   - espacios y NBSP
 *   - NaN → null
 */
const num = (v: string | undefined) => {
  if (v == null || v === "") return null;
  // Quita moneda y espacios
  let cleaned = String(v).replace(/[€$£]|EUR|USD|GBP/gi, "").replace(/\s| /g, "").trim();
  if (cleaned === "") return null;
  // Si tiene coma como separador decimal (formato europeo)
  if (cleaned.includes(",") && !cleaned.includes(".")) {
    cleaned = cleaned.replace(",", ".");
  } else if (cleaned.includes(",") && cleaned.includes(".")) {
    // "1.234,56" europeo  vs  "1,234.56" americano. Decidimos por el último separador.
    if (cleaned.lastIndexOf(",") > cleaned.lastIndexOf(".")) {
      cleaned = cleaned.replace(/\./g, "").replace(",", ".");
    } else {
      cleaned = cleaned.replace(/,/g, "");
    }
  }
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
};
const date = (v: string | undefined) => (v && v !== "" ? new Date(v) : null);
const bool = (v: string | undefined) => v === "true" || v === "True" || v === "1";

async function importCustomers() {
  const rows = readCsv(`customers.csv`);
  let n = 0;
  for (const r of rows) {
    await prisma.customer.upsert({
      where: { id: r.customer_id },
      create: {
        id: r.customer_id,
        customerSegment: r.customer_segment,
        customerLifetimeValue: num(r.customer_lifetime_value) ?? 0,
        customerOrdersCount: num(r.customer_orders_count) ?? 0,
        customerReturnsCount: num(r.customer_returns_count) ?? 0,
        isVip: bool(r.is_vip),
        preferredCity: r.preferred_city || null,
        emailOptIn: bool(r.email_opt_in),
      },
      update: {
        customerSegment: r.customer_segment,
        customerLifetimeValue: num(r.customer_lifetime_value) ?? 0,
        customerOrdersCount: num(r.customer_orders_count) ?? 0,
        customerReturnsCount: num(r.customer_returns_count) ?? 0,
        isVip: bool(r.is_vip),
        preferredCity: r.preferred_city || null,
        emailOptIn: bool(r.email_opt_in),
      },
    });
    n++;
  }
  return n;
}

async function importInventory() {
  const rows = readCsv(`inventory.csv`);
  let n = 0;
  for (const r of rows) {
    await prisma.inventory.upsert({
      where: { sku: r.sku },
      create: {
        sku: r.sku,
        productName: r.product_name,
        category: r.category || null,
        size: r.size || null,
        unitPrice: num(r.unit_price) ?? 0,
        warehouseStock: num(r.warehouse_stock) ?? 0,
        availableUnits: num(r.inventory_available_units) ?? 0,
        reservedUnits: num(r.inventory_reserved_units) ?? 0,
        incomingUnits: num(r.inventory_incoming_units) ?? 0,
        incomingEta: date(r.inventory_incoming_eta),
        sellThroughRateLastHour: num(r.sell_through_rate_last_hour),
        pageViewsLastHour: num(r.product_page_views_last_hour),
        conversionRateLastHour: num(r.conversion_rate_last_hour),
      },
      update: {
        productName: r.product_name,
        category: r.category || null,
        size: r.size || null,
        unitPrice: num(r.unit_price) ?? 0,
        warehouseStock: num(r.warehouse_stock) ?? 0,
        availableUnits: num(r.inventory_available_units) ?? 0,
        reservedUnits: num(r.inventory_reserved_units) ?? 0,
        incomingUnits: num(r.inventory_incoming_units) ?? 0,
        incomingEta: date(r.inventory_incoming_eta),
        sellThroughRateLastHour: num(r.sell_through_rate_last_hour),
        pageViewsLastHour: num(r.product_page_views_last_hour),
        conversionRateLastHour: num(r.conversion_rate_last_hour),
      },
    });
    n++;
  }
  return n;
}

async function importCampaigns() {
  const rows = readCsv(`campaigns.csv`);
  let n = 0;
  for (const r of rows) {
    await prisma.campaign.upsert({
      where: { id: r.campaign_id },
      create: {
        id: r.campaign_id,
        campaignSource: r.campaign_source,
        status: r.status,
        targetSku: r.target_sku,
        targetCity: r.target_city,
        campaignIntensity: r.campaign_intensity,
        budgetSpent: num(r.budget_spent) ?? 0,
        trafficGrowth: num(r.traffic_growth),
        conversionRate: num(r.conversion_rate),
        startedAt: date(r.started_at) ?? new Date(),
      },
      update: {
        campaignSource: r.campaign_source,
        status: r.status,
        targetSku: r.target_sku,
        targetCity: r.target_city,
        campaignIntensity: r.campaign_intensity,
        budgetSpent: num(r.budget_spent) ?? 0,
        trafficGrowth: num(r.traffic_growth),
        conversionRate: num(r.conversion_rate),
        startedAt: date(r.started_at) ?? new Date(),
      },
    });
    n++;
  }
  return n;
}

async function importOrders() {
  const rows = readCsv(`orders.csv`);
  let n = 0;
  let nIncomplete = 0;
  for (const r of rows) {
    const orderValue = num(r.order_value);
    if (orderValue == null) nIncomplete++;
    const data = {
      customer: { connect: { id: r.customer_id } },
      createdAt: date(r.created_at) ?? new Date(),
      orderStatus: r.order_status,
      orderValue: orderValue ?? 0,
      shippingCity: r.shipping_city || null,
      shippingCountry: r.shipping_country || null,
      shippingMethod: r.shipping_method || null,
      customerSegment: r.customer_segment || null,
      campaignSource: r.campaign_source || null,
    } as const;
    await prisma.order.upsert({
      where: { id: r.order_id },
      create: { id: r.order_id, ...data },
      update: data,
    });
    n++;
  }
  if (nIncomplete > 0) console.log(`    (${nIncomplete} con order_value vacío → 0)`);
  return n;
}

async function importOrderItems() {
  const rows = readCsv(`order_items.csv`);
  // Borramos los items previos y recreamos (más simple que upsert con clave compuesta)
  await prisma.orderItem.deleteMany();
  let n = 0;
  for (const r of rows) {
    await prisma.orderItem.create({
      data: {
        orderId: r.order_id,
        sku: r.sku,
        productName: r.product_name,
        category: r.category || null,
        size: r.size || null,
        quantity: num(r.quantity) ?? 1,
        unitPrice: num(r.unit_price) ?? 0,
      },
    });
    n++;
  }
  return n;
}

async function importTickets() {
  const rows = readCsv(`support_tickets.csv`);
  let n = 0;
  for (const r of rows) {
    await prisma.ticket.upsert({
      where: { id: r.ticket_id },
      create: {
        id: r.ticket_id,
        orderId: r.order_id || null,
        customerId: r.customer_id || null,
        createdAt: date(r.created_at) ?? new Date(),
        channel: r.channel,
        message: r.support_ticket_message,
        urgency: r.support_ticket_urgency,
        sentiment: r.support_ticket_sentiment,
      },
      update: {
        orderId: r.order_id || null,
        customerId: r.customer_id || null,
        createdAt: date(r.created_at) ?? new Date(),
        channel: r.channel,
        message: r.support_ticket_message,
        urgency: r.support_ticket_urgency,
        sentiment: r.support_ticket_sentiment,
      },
    });
    n++;
  }
  return n;
}

async function main() {
  console.log("→ Importando dataset del reto Scuffers Ops Tower\n");
  console.log(`  CSV dir:      ${CSV_DIR}`);

  // Orden importa: customers/inventory/campaigns primero (sin FKs),
  // después orders (depende de customers), después order_items y
  // tickets (dependen de orders/customers).

  const customers = await importCustomers();
  console.log(`  Customer:    ${customers} filas`);

  const inventory = await importInventory();
  console.log(`  Inventory:   ${inventory} filas`);

  const campaigns = await importCampaigns();
  console.log(`  Campaign:    ${campaigns} filas`);

  const orders = await importOrders();
  console.log(`  Order:       ${orders} filas`);

  const orderItems = await importOrderItems();
  console.log(`  OrderItem:   ${orderItems} filas`);

  const tickets = await importTickets();
  console.log(`  Ticket:      ${tickets} filas`);

  console.log("\n✓ Import completo.\n");
}

main()
  .catch((e) => {
    console.error("✗ Error en import:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
