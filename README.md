# Scuffers AI Ops Tower

Copiloto operativo para un drop de alta demanda en Scuffers. El sistema cruza pedidos, tickets, campañas, inventario y una Shipping API para priorizar las 10 acciones más importantes que el equipo debe ejecutar ahora mismo.

Proyecto construido para el hackathon `UDIA × ESIC 2026` en unas 2 horas.

## Problema que resuelve

Durante un drop de alta demanda, el equipo de operaciones necesita decidir qué hacer primero entre pedidos, tickets, campañas y logística. El problema no es solo ver datos, sino convertir ruido operativo en una lista corta de acciones accionables, justificadas y priorizadas.

## Qué hace

- `Signal Engine`: detecta señales determinísticas sobre stock, campañas, tickets VIP, pedidos sospechosos y estados críticos de envío.
- `LLM Reasoner`: usa `Gemini 2.5 Flash` para priorizar, justificar y diversificar el `TOP 10` entre campañas, clientes y operaciones.
- `UI Control Tower`: dashboard en Next.js con tabs por vertical, modales HITL para aprobar respuestas y drawer de copiloto conversacional.

## Los 3 pilares

El producto organiza la operación en tres verticales claras, cada una con dueño y tipo de acción.

- `Campañas & Coste`: orientado a marketing. Detecta campañas con SKU sin stock, campañas con conversión por debajo de baseline y oportunidades de redirección a tallas con stock.
- `Soporte & Clientes`: orientado a customer care. Prioriza tickets urgentes, clientes VIP en riesgo y clusters de quejas repetidas para resolver varias conversaciones con una sola aprobación humana.
- `Operativa & Logística`: orientado a operations. Destaca pedidos VIP o express, casos sospechosos y alertas logísticas críticas usando la Shipping API.

## Cómo funciona

La arquitectura está pensada para ser robusta con datos imperfectos y rápida de demostrar.

1. `Signal Engine`: genera candidatos con score usando reglas determinísticas y evidencia numérica.
2. `Shipping enrichment`: añade contexto logístico a los pedidos relevantes sin consultar todo el universo de órdenes.
3. `LLM Reasoner`: devuelve exactamente las acciones más relevantes y justificadas.
4. `Control Tower UI`: muestra el `TOP 10`, KPIs, modales HITL y estado operativo por vertical.

## Copiloto conversacional

Además del dashboard, el proyecto incluye un chat lateral para consultar el estado operativo en lenguaje natural.

- Puede resumir KPIs, recuperar el `TOP 10`, buscar clientes, pedidos, tickets y SKUs.
- Muestra las tool calls durante el razonamiento para que el usuario vea qué datos ha consultado.
- Propone acciones nuevas, pero no ejecuta infraestructura crítica por sí solo.
- El flujo principal usa `Gemini function calling` y deja las decisiones sensibles en modo `human-in-the-loop`.

## Stack

- `apps/web`: Next.js 16, React 19, TypeScript, Tailwind, Prisma
- `apps/agent`: FastAPI, SQLAlchemy, Pydantic, httpx, google-genai, LangGraph
- `DB`: PostgreSQL
- `LLM`: Gemini 2.5 Flash via Vertex AI / API key

## Requisitos

- Node.js `20+`
- Python `3.12+`
- PostgreSQL `14+`
- Un `.env` en la raíz del repo

## Variables de entorno mínimas

```bash
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/scuffers
AGENT_PORT=8000
AGENT_URL=http://localhost:8000
NEXT_PUBLIC_AGENT_URL=http://localhost:8000
WEB_PORT=3002
VERTEX_API_KEY=...
```

Opcionales pero recomendadas para la demo completa:

```bash
SHIPPING_API_URL=...
SHIPPING_CANDIDATE_ID=...
```

El fichero base es `.env.example`:

```bash
cp .env.example .env
```

## Cómo ejecutarlo

### 1. Instalar dependencias

```bash
npm install
cd apps/agent
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cd ../..
```

### 2. Preparar la base de datos

Con Postgres levantado y `DATABASE_URL` apuntando a tu instancia:

```bash
npm run db:generate
npm run db:push
```

### 3. Cargar datos del reto

El dashboard actual del Ops Tower usa las tablas `Customer`, `Order`, `OrderItem`, `Inventory`, `Campaign` y `Ticket`, así que para la demo principal necesitas importar los CSVs del reto.

```bash
export SCUFFERS_CSV_DIR="/ruta/a/candidate_csvs"
npm run db:import
```

La carpeta debe contener estos 6 ficheros:

- `customers.csv`
- `orders.csv`
- `order_items.csv`
- `inventory.csv`
- `campaigns.csv`
- `support_tickets.csv`

Nota importante: `npm run db:seed` siembra el kit original, pero no alimenta el dashboard actual del Ops Tower.

### 4. Levantar backend y frontend

En dos terminales:

```bash
npm run dev:agent
```

```bash
npm run dev:web
```

### 5. Abrir la aplicación

```bash
open http://localhost:3002/dashboard
```

Flujo recomendado de demo:

1. Entra en `/dashboard`.
2. Pulsa `Recompute` para generar el `TOP 10`.
3. Revisa las tabs `Campañas`, `Clientes` y `Operaciones`.
4. Abre una acción de comunicación para probar el flujo `HITL`.
5. Usa el copiloto lateral para consultar clientes, pedidos o acciones.

## Endpoints principales

- `POST /ops/recompute`: recalcula el TOP 10
- `GET /ops/actions`: devuelve el último batch persistido
- `GET /ops/kpis`: KPIs agregados del dashboard
- `GET /ops/bulk-clusters`: clusters de mensajes repetidos
- `POST /copilot/chat`: copiloto conversacional con tools

## Futuras implementaciones

### Mejoras de negocio

- Ejecutar acciones reales sobre canales externos como Meta Ads, TikTok Ads, email o CRM.
- Medir impacto posterior a cada acción para cerrar el loop entre recomendación y resultado.
- Añadir más señales sobre LTV, riesgo de churn, rotura de stock y comportamiento geográfico.
- Evolucionar el producto a un entorno multi-brand y con roles por equipo.

### Mejoras técnicas

- Sustituir la cache en memoria de shipping por Redis con TTL.
- Desacoplar recompute y enrichment en jobs asíncronos para cargas más grandes.
- Persistir memoria conversacional del copiloto por usuario.
- Añadir audit log completo de aprobaciones, descartes y ejecuciones.
- Preparar integraciones productivas con auth, observabilidad y despliegue horizontal.

## Notas útiles

- Si falta `VERTEX_API_KEY`, el dashboard puede cargar, pero `recompute`, drafts y copiloto no funcionarán.
- Si no defines `SHIPPING_API_URL` y `SHIPPING_CANDIDATE_ID`, el sistema sigue funcionando, pero sin enriquecimiento logístico.
- El import de CSVs es idempotente: puedes relanzarlo sin romper la demo.
- El copiloto principal del Ops Tower usa `Gemini function calling` sin `LangGraph`; `LangGraph` sigue presente para el flujo legacy `POST /chat` y su checkpoint HITL.
- El entrypoint principal del producto es `http://localhost:3002/dashboard`.
