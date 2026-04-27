/**
 * Seed con datos creíbles inspirados en el catálogo real de scuffers.com.
 * Genera, en español:
 *   - 10 productos (catálogo extraído de scuffers.com en abril 2026)
 *   - ~120 clientes (~15% VIP)
 *   - 80 pedidos con items (tallas reales)
 *   - 200 incidencias variadas
 *   - 50 influencers con métricas
 *   - 30 reseñas negativas de Instagram
 *   - 30 días de snapshot de KPIs
 *
 * Usa un PRNG con semilla para reproducibilidad. Antes de regenerar, limpia
 * todas las tablas (no afecta otras DBs).
 */
import {
  PrismaClient,
  EstadoPedido,
  CanalIncidencia,
  CategoriaIncidencia,
  SeveridadIncidencia,
  EstadoIncidencia,
  PlataformaInfluencer,
  FuenteResena,
  EstadoResena,
} from "@prisma/client";

const prisma = new PrismaClient();

// ────────────────────────────────────────────────────────────────
// PRNG sembrado (mulberry32) — seed = "scuffers"
// ────────────────────────────────────────────────────────────────
function mulberry32(seed: number) {
  return () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(0x5cf5ff5e); // "SCFF" en hex
const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)];
const range = (min: number, max: number) => Math.floor(rand() * (max - min + 1)) + min;
const chance = (p: number) => rand() < p;

// ────────────────────────────────────────────────────────────────
// CATÁLOGO real de scuffers.com (snapshot abril 2026)
// ────────────────────────────────────────────────────────────────
type Producto = {
  sku: string;
  nombre: string;
  categoria: "hoodie" | "tshirt" | "pants" | "shorts" | "outerwear" | "long_sleeve";
  precio: number;
  tallas: string[];
  color: string;
};

const CATALOGO: Producto[] = [
  { sku: "SCF-RAW-HD-BURG", nombre: "Raw Hoodie Burgundy", categoria: "hoodie", precio: 75, tallas: ["S", "M", "L", "XL"], color: "burgundy" },
  { sku: "SCF-CLUB-ZP-PINK", nombre: "Club Zipper Pink", categoria: "hoodie", precio: 89, tallas: ["S", "M", "L", "XL"], color: "pink" },
  { sku: "SCF-SHELL-SP-NAVY", nombre: "Shell Sweatpants Navy", categoria: "pants", precio: 69, tallas: ["S", "M", "L", "XL"], color: "navy" },
  { sku: "SCF-SIGN-TS-NAVY", nombre: "Sign T-Shirt Navy", categoria: "tshirt", precio: 39, tallas: ["S", "M", "L", "XL", "XXL"], color: "navy" },
  { sku: "SCF-VING-LS-BLUE", nombre: "Ving Longsleeve Blue", categoria: "long_sleeve", precio: 49, tallas: ["S", "M", "L", "XL"], color: "blue" },
  { sku: "SCF-CAKE-JK-PINK", nombre: "Cake Jacket Pink", categoria: "outerwear", precio: 95, tallas: ["S", "M", "L"], color: "pink" },
  { sku: "SCF-GS-JK-NAVY", nombre: "Grand Slam Navy Jacket", categoria: "outerwear", precio: 82, tallas: ["XS", "S", "M", "L", "XL", "XXL"], color: "navy" },
  { sku: "SCF-GS-JK-GREEN", nombre: "Grand Slam Green Jacket", categoria: "outerwear", precio: 82, tallas: ["XS", "S", "M", "L", "XL", "XXL"], color: "green" },
  { sku: "SCF-MOWA-JR-BLUE", nombre: "Mowa Blue Jorts", categoria: "shorts", precio: 69, tallas: ["32", "34", "36", "38", "40", "42"], color: "blue" },
  { sku: "SCF-MOWA-JR-YEL", nombre: "Mowa Yellow Jorts", categoria: "shorts", precio: 69, tallas: ["32", "34", "36", "38", "40", "42"], color: "yellow" },
];

// ────────────────────────────────────────────────────────────────
// NOMBRES, CIUDADES, etc.
// ────────────────────────────────────────────────────────────────
const NOMBRES = [
  "Marc", "Laia", "Pol", "Júlia", "Aitor", "Carla", "Sergi", "Paula", "Iván", "Nuria",
  "Adrià", "Sara", "Hugo", "Lucía", "Marcos", "Elena", "Diego", "Marta", "Jorge", "Aina",
  "Mateo", "Valeria", "David", "Andrea", "Alejandro", "Berta", "Bruno", "Clara", "Daniel", "Eva",
  "Eric", "Gemma", "Nico", "Irene", "Joel", "Carmen", "Lucas", "Inés", "Roger", "Lola",
  "Álex", "Greta", "Quim", "Helena", "Xavi", "Anna", "Biel", "Rocío", "Iker", "Vega",
];
const APELLIDOS = [
  "García", "López", "Martínez", "Sánchez", "Pérez", "Rodríguez", "Fernández", "Gómez", "Ruiz",
  "Hernández", "Jiménez", "Álvarez", "Moreno", "Muñoz", "Ortiz", "Romero", "Torres", "Vega",
  "Castro", "Serrano", "Iglesias", "Domínguez", "Vidal", "Soto", "Mora", "Crespo", "Bosch",
];
const CIUDADES = [
  "Barcelona", "Madrid", "Valencia", "Sevilla", "Bilbao", "Zaragoza", "Málaga", "Granada",
  "Vigo", "Murcia", "Palma", "San Sebastián", "Pamplona", "Vitoria", "Tarragona", "Girona",
];

const fullName = () => `${pick(NOMBRES)} ${pick(APELLIDOS)}`;
const slug = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "");
const emailFor = (n: string, i: number) => `${slug(n)}.${i}@example.com`;

// ────────────────────────────────────────────────────────────────
// PLANTILLAS de incidencias (200 casos creíbles)
// ────────────────────────────────────────────────────────────────
type Plantilla = {
  canal: CanalIncidencia;
  categoria: CategoriaIncidencia;
  severidad_default: SeveridadIncidencia;
  texto: (p: { producto: string; talla: string | null; ciudad: string }) => string;
};

const PLANTILLAS: Plantilla[] = [
  // TALLA
  { canal: "EMAIL", categoria: "TALLA", severidad_default: "MEDIA",
    texto: ({ producto, talla }) => `Hola, he comprado el ${producto} en talla ${talla} y me queda enorme. ¿Puedo cambiarlo por una talla menos sin coste de envío?` },
  { canal: "INSTAGRAM_DM", categoria: "TALLA", severidad_default: "MEDIA",
    texto: ({ producto, talla }) => `eyy, el ${producto} en ${talla} me sale muy ajustado, suele cortar pequeño? me animo con la siguiente talla?` },
  { canal: "WHATSAPP", categoria: "TALLA", severidad_default: "BAJA",
    texto: ({ producto, talla }) => `Buenas, necesito saber si la ${talla} del ${producto} corresponde a un fit oversize o regular antes de pedirla.` },
  { canal: "CHAT_WEB", categoria: "TALLA", severidad_default: "ALTA",
    texto: ({ producto, talla }) => `Es la TERCERA vez que compro y la talla ${talla} del ${producto} me queda diferente cada vez. Esto no puede ser, me estáis tomando el pelo.` },

  // ENVIO
  { canal: "EMAIL", categoria: "ENVIO", severidad_default: "MEDIA",
    texto: ({ producto, ciudad }) => `Pedí el ${producto} hace 8 días con destino ${ciudad} y aún no me ha llegado. El tracking dice "en tránsito" pero no actualiza desde el martes.` },
  { canal: "WHATSAPP", categoria: "ENVIO", severidad_default: "ALTA",
    texto: ({ ciudad }) => `Llevo 12 días esperando el pedido a ${ciudad} y nadie me responde. Necesito el envío para un evento mañana, esto es inaceptable.` },
  { canal: "INSTAGRAM_DM", categoria: "ENVIO", severidad_default: "BAJA",
    texto: ({ producto }) => `Hola, ¿podéis confirmarme cuándo enviáis el ${producto}? Lo pedí ayer y no he recibido confirmación.` },
  { canal: "CHAT_WEB", categoria: "ENVIO", severidad_default: "CRITICA",
    texto: ({ producto, ciudad }) => `URGENTE: El ${producto} aparece como entregado en ${ciudad} pero NO lo he recibido. He hablado con la mensajería y dicen que lo dejaron en buzón. No tengo buzón. Necesito reembolso o reposición YA.` },

  // DEVOLUCION
  { canal: "EMAIL", categoria: "DEVOLUCION", severidad_default: "MEDIA",
    texto: ({ producto }) => `Quiero devolver el ${producto}, me genera carga el proceso porque vuestra web no me deja generar la etiqueta de devolución.` },
  { canal: "INSTAGRAM_DM", categoria: "DEVOLUCION", severidad_default: "BAJA",
    texto: ({ producto }) => `Cómo devuelvo el ${producto}? No me convence el corte y quiero recuperar el dinero.` },
  { canal: "CHAT_WEB", categoria: "DEVOLUCION", severidad_default: "ALTA",
    texto: ({ producto }) => `Devolví el ${producto} hace 3 SEMANAS y aún no me han hecho el reembolso. Voy a poner una reclamación en consumo si no me responden hoy.` },

  // CALIDAD
  { canal: "EMAIL", categoria: "CALIDAD", severidad_default: "ALTA",
    texto: ({ producto }) => `Después de UN solo lavado, el ${producto} ha encogido y la costura del puño se ha abierto. La calidad no corresponde al precio pagado.` },
  { canal: "INSTAGRAM_DM", categoria: "CALIDAD", severidad_default: "ALTA",
    texto: ({ producto }) => `Llevo dos semanas con el ${producto} y se le están saliendo los hilos del cuello. Para 89€ esperaba bastante más.` },
  { canal: "CHAT_WEB", categoria: "CALIDAD", severidad_default: "CRITICA",
    texto: ({ producto }) => `El ${producto} llegó con una mancha de aceite y un agujero pequeño en la espalda. Defecto de fábrica claro. Quiero reembolso íntegro y compensación por el tiempo perdido.` },
  { canal: "WHATSAPP", categoria: "CALIDAD", severidad_default: "MEDIA",
    texto: ({ producto }) => `El ${producto} destiñe a saco al lavar. ¿Es normal? Se me ha manchado otra prenda.` },

  // PAGO
  { canal: "EMAIL", categoria: "PAGO", severidad_default: "ALTA",
    texto: () => `Me habéis cobrado dos veces el mismo pedido. Tengo dos cargos de la misma cantidad en el banco. Necesito que me devolváis uno de los importes ya.` },
  { canal: "CHAT_WEB", categoria: "PAGO", severidad_default: "CRITICA",
    texto: () => `Me estáis cobrando una cuota mensual que YO NO HE AUTORIZADO. ¿Qué clase de fraude es este? Voy a dar de baja la tarjeta y pongo denuncia.` },
  { canal: "WHATSAPP", categoria: "PAGO", severidad_default: "BAJA",
    texto: () => `Aceptáis Bizum? No me deja pagar con tarjeta y querría hacer el pedido hoy.` },

  // OTRO
  { canal: "INSTAGRAM_DM", categoria: "OTRO", severidad_default: "BAJA",
    texto: ({ producto }) => `Cuándo restock del ${producto}? Lo quiero en talla L y lleva 2 semanas agotado` },
  { canal: "EMAIL", categoria: "OTRO", severidad_default: "BAJA",
    texto: () => `¿Tenéis colaboración con stylists? Trabajo con marcas pequeñas y me gustaría hablar de algo más serio para AW26.` },
];

// ────────────────────────────────────────────────────────────────
// PLANTILLAS de reseñas negativas Instagram
// ────────────────────────────────────────────────────────────────
const RESENAS_NEG = [
  ({ producto }: { producto: string }) => `el ${producto} llegó con la etiqueta arrancada y oliendo raro, decepción total`,
  ({ producto }: { producto: string }) => `pedí el ${producto} para mi novio, talla M y le sale como una L grande, otra vez patrones random`,
  ({ producto }: { producto: string }) => `${producto} se descosió a la semana, esto antes era otra cosa`,
  ({ producto }: { producto: string }) => `compré el ${producto} y aún espero el pedido, llevo 11 días, atención al cliente cero`,
  ({ producto }: { producto: string }) => `el color del ${producto} en la web no se parece al real, mucho más apagado en mano`,
  ({ producto }: { producto: string }) => `el envío del ${producto} costó casi tanto como la prenda y encima llegó tarde`,
  ({ producto }: { producto: string }) => `el ${producto} me quedó pequeño, pedí cambio y aún sigo esperando respuesta del email después de 5 días`,
  ({ producto }: { producto: string }) => `la calidad del ${producto} no justifica el precio, prefiero comprar en marcas más serias`,
  ({ producto }: { producto: string }) => `${producto} tela muy fina, en pleno mayo ya da calor, nada que ver con la descripción`,
  ({ producto }: { producto: string }) => `me llegó el ${producto} mal y cuando reclamé me dijeron que era culpa mía, nunca más`,
];

// ────────────────────────────────────────────────────────────────
// Helpers fechas
// ────────────────────────────────────────────────────────────────
const HOY = new Date();
HOY.setHours(0, 0, 0, 0);
function diasAtras(n: number) {
  return new Date(HOY.getTime() - n * 86_400_000);
}

// ────────────────────────────────────────────────────────────────
// MAIN
// ────────────────────────────────────────────────────────────────
async function clean() {
  await prisma.kpiSnapshot.deleteMany();
  await prisma.hitlCheckpoint.deleteMany();
  await prisma.resena.deleteMany();
  await prisma.influencer.deleteMany();
  await prisma.incidencia.deleteMany();
  await prisma.pedidoItem.deleteMany();
  await prisma.pedido.deleteMany();
  await prisma.cliente.deleteMany();
}

async function seedClientes(n: number) {
  const out: { id: string; nombre: string; ciudad: string; esVip: boolean }[] = [];
  for (let i = 0; i < n; i++) {
    const nombre = fullName();
    const ciudad = pick(CIUDADES);
    const esVip = chance(0.15);
    const totalGastado = esVip ? range(800, 4500) : range(0, 700);
    const c = await prisma.cliente.create({
      data: {
        nombre,
        email: emailFor(nombre, i),
        telefono: chance(0.3) ? `+34 6${range(10000000, 99999999)}` : null,
        ciudad,
        esVip,
        totalGastado,
      },
    });
    out.push({ id: c.id, nombre, ciudad, esVip });
  }
  return out;
}

async function seedPedidos(clientes: { id: string }[], n: number) {
  const out: { id: string; numero: string; items: { producto: Producto; talla: string }[]; clienteId: string }[] = [];
  for (let i = 0; i < n; i++) {
    const cliente = pick(clientes);
    const nItems = chance(0.5) ? 1 : range(2, 3);
    const itemsBuf: { producto: Producto; talla: string; cantidad: number }[] = [];
    for (let j = 0; j < nItems; j++) {
      const p = pick(CATALOGO);
      const talla = pick(p.tallas);
      itemsBuf.push({ producto: p, talla, cantidad: chance(0.85) ? 1 : 2 });
    }
    const total = itemsBuf.reduce((s, it) => s + it.producto.precio * it.cantidad, 0);
    const estado: EstadoPedido = pick(["PAGADO", "ENVIADO", "ENTREGADO", "ENTREGADO", "ENTREGADO", "DEVUELTO"] as const);
    const numero = `SCF-${(10000 + i).toString().padStart(5, "0")}`;
    const createdAt = diasAtras(range(0, 60));

    const ped = await prisma.pedido.create({
      data: {
        numero,
        clienteId: cliente.id,
        estado,
        total,
        moneda: "EUR",
        trackingUrl: estado !== "PAGADO" && chance(0.7) ? `https://tracking.example.com/${numero}` : null,
        createdAt,
        updatedAt: createdAt,
        items: {
          create: itemsBuf.map((it) => ({
            productoSku: it.producto.sku,
            productoNombre: it.producto.nombre,
            talla: it.talla,
            cantidad: it.cantidad,
            precio: it.producto.precio,
          })),
        },
      },
    });
    out.push({
      id: ped.id,
      numero,
      clienteId: cliente.id,
      items: itemsBuf.map((it) => ({ producto: it.producto, talla: it.talla })),
    });
  }
  return out;
}

async function seedIncidencias(
  clientes: { id: string; ciudad: string }[],
  pedidos: { id: string; items: { producto: Producto; talla: string }[]; clienteId: string }[],
  n: number
) {
  for (let i = 0; i < n; i++) {
    const cliente = pick(clientes);
    const pedido = chance(0.7) ? pedidos.find((p) => p.clienteId === cliente.id) ?? pick(pedidos) : null;
    const plantilla = pick(PLANTILLAS);
    const item = pedido?.items[0];
    const ctx = {
      producto: item?.producto.nombre ?? pick(CATALOGO).nombre,
      talla: item?.talla ?? pick(["S", "M", "L"]),
      ciudad: cliente.ciudad,
    };
    const mensaje = plantilla.texto(ctx);

    // Severidad: normalmente la default, pero un VIP escala 1 nivel arriba
    let severidad = plantilla.severidad_default;
    if (chance(0.15)) {
      const order: SeveridadIncidencia[] = ["BAJA", "MEDIA", "ALTA", "CRITICA"];
      const idx = Math.min(order.indexOf(severidad) + 1, 3);
      severidad = order[idx];
    }

    // Estado: distribución realista
    const estado: EstadoIncidencia = pick([
      "NUEVA", "NUEVA", "NUEVA",
      "TRIAGE_AUTO", "TRIAGE_AUTO",
      "PENDIENTE_APROBACION", "PENDIENTE_APROBACION",
      "RESPONDIDA", "RESPONDIDA",
      "RESUELTA",
    ] as const);

    const requiereAprobacion = estado === "PENDIENTE_APROBACION" || (severidad === "CRITICA" && chance(0.6)) || (severidad === "ALTA" && chance(0.3));

    const createdAt = diasAtras(range(0, 30));
    await prisma.incidencia.create({
      data: {
        canal: plantilla.canal,
        categoria: plantilla.categoria,
        severidad,
        estado,
        clienteId: cliente.id,
        pedidoId: pedido?.id,
        mensaje,
        resumen: null,
        draftSugerido: estado === "PENDIENTE_APROBACION" || estado === "TRIAGE_AUTO"
          ? `Lo siento por la situación. Vamos a revisar el pedido y te contestamos antes de 24h con una solución concreta.`
          : null,
        respuestaHumana: estado === "RESPONDIDA" || estado === "RESUELTA"
          ? `Hola ${cliente.id.slice(0, 0) /* placeholder */}, gracias por escribirnos. Hemos revisado tu caso y vamos a proceder según lo acordado.`
          : null,
        requiereAprobacion,
        aprobadoPor: estado === "RESPONDIDA" || estado === "RESUELTA" ? "soporte@scuffers.com" : null,
        aprobadoAt: estado === "RESPONDIDA" || estado === "RESUELTA" ? createdAt : null,
        createdAt,
        updatedAt: createdAt,
      },
    });
  }
}

async function seedInfluencers(n: number) {
  const HANDLES_BASE = [
    "drippy", "rawmoda", "callejera", "raveros", "cinturon", "barriacid",
    "modernita", "pollito", "vampyrx", "neonkid", "sonderlx", "yeyeo",
    "modaloca", "chocoatacks", "trapyrunway", "ancha", "diariosdebci",
    "berlinx", "atelxer", "muscaria",
  ];
  for (let i = 0; i < n; i++) {
    const baseHandle = pick(HANDLES_BASE);
    // sufijo numérico determinista basado en el índice → garantiza unicidad
    const handle = `${baseHandle}_${i + 1}`;
    const seguidores = pick([
      range(2_000, 8_000),
      range(8_000, 25_000),
      range(25_000, 80_000),
      range(80_000, 200_000),
      range(200_000, 600_000),
    ]);
    const er = +(rand() * 0.06 + 0.005).toFixed(4); // 0.5%–6.5%
    const plataforma: PlataformaInfluencer = pick(["INSTAGRAM", "INSTAGRAM", "INSTAGRAM", "TIKTOK", "TIKTOK", "YOUTUBE"] as const);
    const vertical = pick(["streetwear", "lifestyle", "music", "skate", "viajes"]);
    const cpm = chance(0.4) ? +(rand() * 25 + 5).toFixed(2) : null;
    const ventas = chance(0.6) ? +(rand() * 2500 * (seguidores / 25_000)).toFixed(2) : 0;

    await prisma.influencer.create({
      data: {
        handle,
        nombre: `${pick(NOMBRES)} ${pick(APELLIDOS)}`,
        plataforma,
        seguidores,
        engagementRate: er,
        vertical,
        ciudad: pick(CIUDADES),
        ultimoCpm: cpm,
        ventasAtribuidas: ventas,
      },
    });
  }
}

async function seedResenas(n: number) {
  for (let i = 0; i < n; i++) {
    const producto = pick(CATALOGO);
    const fn = pick(RESENAS_NEG);
    const texto = fn({ producto: producto.nombre });
    const estado: EstadoResena = pick([
      "NUEVA", "NUEVA", "NUEVA", "NUEVA",
      "DRAFT_GENERADO", "DRAFT_GENERADO",
      "PENDIENTE_APROBACION",
      "PUBLICADA",
      "IGNORADA",
    ] as const);

    const createdAt = diasAtras(range(0, 45));
    await prisma.resena.create({
      data: {
        fuente: pick(["INSTAGRAM", "INSTAGRAM", "INSTAGRAM", "TRUSTPILOT", "GOOGLE"] as const) as FuenteResena,
        autor: pick(HANDLES_AUTORES) + (chance(0.3) ? range(1, 99) : ""),
        estrellas: pick([1, 1, 2, 2, 3]),
        texto,
        productoSku: producto.sku,
        estado,
        draftSugerido: estado === "DRAFT_GENERADO" || estado === "PENDIENTE_APROBACION"
          ? `Hola, sentimos la experiencia. Te escribimos por DM para revisar tu pedido y proponerte una solución concreta.`
          : null,
        requiereAprobacion: estado === "DRAFT_GENERADO" || estado === "PENDIENTE_APROBACION",
        respuestaHumana: estado === "PUBLICADA" ? `Sentimos lo ocurrido — te hemos contactado por privado para resolver el problema.` : null,
        aprobadoPor: estado === "PUBLICADA" || estado === "IGNORADA" ? "comunidad@scuffers.com" : null,
        aprobadoAt: estado === "PUBLICADA" || estado === "IGNORADA" ? createdAt : null,
        createdAt,
        updatedAt: createdAt,
      },
    });
  }
}
const HANDLES_AUTORES = [
  "iamcarla", "rauloff", "marcvas_", "lalapau", "yeyestyle", "the.diego",
  "claradev", "noiete", "raulglez", "elsa.exe", "barx_h", "sofia.k",
];

async function seedKpiSnapshots() {
  for (let d = 0; d < 30; d++) {
    const fecha = diasAtras(d);
    const pedidos = range(8, 26);
    const ingresos = +(pedidos * (rand() * 50 + 55)).toFixed(2);
    const ticketMedio = +(ingresos / Math.max(pedidos, 1)).toFixed(2);
    await prisma.kpiSnapshot.upsert({
      where: { fecha },
      update: {},
      create: {
        fecha,
        pedidosTotal: pedidos,
        pedidosVip: Math.round(pedidos * 0.18),
        ingresos,
        ticketMedio,
        incidenciasNuevas: range(2, 14),
        incidenciasPendientesHitl: range(0, 6),
        resenasNegativas: range(0, 4),
        nps: +(rand() * 30 + 35).toFixed(1),
      },
    });
  }
}

async function main() {
  console.log("→ Limpiando tablas Scuffers (no toca otras DBs)…");
  await clean();

  console.log("→ Clientes…");
  const clientes = await seedClientes(120);
  console.log(`  ${clientes.length} clientes (${clientes.filter((c) => c.esVip).length} VIP)`);

  console.log("→ Pedidos + items…");
  const pedidos = await seedPedidos(clientes, 80);
  console.log(`  ${pedidos.length} pedidos`);

  console.log("→ Incidencias…");
  await seedIncidencias(clientes, pedidos, 200);

  console.log("→ Influencers…");
  await seedInfluencers(50);

  console.log("→ Reseñas…");
  await seedResenas(30);

  console.log("→ KPI snapshots (30 días)…");
  await seedKpiSnapshots();

  console.log("\n✓ Seed completo.\n");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
