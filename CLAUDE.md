# Scuffers Hackathon Kit

Kit técnico cableado para hackathon de IA aplicada a operaciones de e-commerce de moda (marca **Scuffers**, streetwear). El objetivo es que el día del evento todo esté listo y pueda centrarme en producto, no en config.

## Stack

- **Web** (`apps/web`): Next.js 15 (App Router) + TypeScript + Tailwind v4 + shadcn primitives + Prisma. Despliegue → Vercel.
- **Agent** (`apps/agent`): Python 3.12 + FastAPI + LangGraph + Anthropic SDK. Despliegue → Railway.
- **DB**: Postgres (local en dev, Neon en prod) vía Prisma.
- **Modelos**: Claude Sonnet 4.6 (cerebro) · Haiku 4.5 (clasificación rápida) · GPT-4o vía OpenRouter (fallback, OFF por defecto).
- **Voz**: Deepgram (STT) + ElevenLabs (TTS), push-to-talk.

## Convenciones

- **Idioma**: todo el contenido user-facing (UI, prompts, seed) en **español**.
- **Estilo de marca**: dos themes conmutables — `neod` (near-black + lima `#D4FF3E`, tipografía display) y `saas` (neutro limpio).
- **Env vars**: todas validadas con zod (web) / pydantic (agent) al arranque. Si falta una crítica, el proceso se cae con error claro. Naming: existing keys con prefijo `APP_*` se mantienen, lo nuevo va sin prefijo.
- **Tools del agente**: cada uno es un **nodo de LangGraph** + un **endpoint FastAPI individual** para poder probarlo aislado. Todos pueden emitir `requiere_aprobacion_humana: true` para ir al inbox HITL.
- **Commits**: frecuentes, mensajes descriptivos, en español o inglés (consistente por sesión).
- **Polish**: el cableado va primero. El pulido visual lo hace el usuario con `/polish` después.

## Comandos comunes

```bash
# Levantar todo en local
npm run dev:web        # Next.js en :3000
npm run dev:agent      # FastAPI en :8000

# DB
npm run db:push        # sync schema → postgres (dev)
npm run db:migrate     # crear migración
npm run db:seed        # cargar datos seed
npm run db:studio      # Prisma Studio

# Health check rápido
open http://localhost:3000   # landing con 6 tarjetas (todo verde = listo)
```

## Estructura

```
scuffers/
├── apps/
│   ├── web/           # Next.js
│   │   ├── prisma/schema.prisma
│   │   └── src/
│   │       ├── app/page.tsx              ← landing health checks
│   │       ├── app/api/health/*/route.ts ← 6 endpoints de health
│   │       ├── app/(dashboard)/...       ← pantallas de la app
│   │       ├── components/
│   │       └── lib/{env,prisma,agent}.ts
│   └── agent/         # FastAPI
│       └── app/
│           ├── main.py
│           ├── settings.py
│           ├── graph.py                  ← LangGraph
│           ├── tools/                    ← los 5 tools
│           └── routes/{health,tools,chat}.py
└── .claude/commands/  ← /new-tool, /new-screen, /polish, /deploy
```

## Los 5 tools del agente

Cada uno: nodo de grafo + endpoint `POST /tools/{nombre}`. Devuelven JSON con la forma:

```ts
{ result: <payload>, requiere_aprobacion_humana: boolean, motivo?: string }
```

| Tool | Signature (input → output) | Cuándo pide humano |
|---|---|---|
| `triage_incidencia` | `{mensaje, cliente_id?}` → `{categoria, severidad, accion_sugerida}` | severidad ≥ alta |
| `responder_con_contexto_pedido` | `{pedido_id, mensaje}` → `{draft, datos_pedido_usados}` | siempre (HITL por defecto) |
| `priorizar_influencer` | `{presupuesto, vertical?}` → `{ranking: [{influencer_id, score, razon}]}` | nunca |
| `detectar_patron_incidencias` | `{ventana_dias}` → `{patrones: [{tema, count, ejemplos}]}` | si count ≥ 5 |
| `responder_resena` | `{resena_id}` → `{draft, tono}` | siempre |

## Grafo

`planner → executor → checkpoint_hitl → fin`

El checkpoint pausa cuando un tool marca `requiere_aprobacion_humana`, persiste estado (en DB), y expone `POST /chat/resume` para reanudar tras la decisión humana.

## Slash commands

- `/new-tool <nombre>` — añade tool nuevo siguiendo el patrón de los 5.
- `/new-screen <ruta>` — crea página Next.js con layout estándar y estados loading/empty/error theme-aware.
- `/polish` — mejora la pantalla actual con skeletons, empty states, animaciones sutiles.
- `/deploy` — commit, push, espera a Vercel, abre la URL.

## Cosas que NO debe hacer Claude

- Tomar decisiones de producto.
- Inventar lógica de negocio fuera de los 5 tools (su lógica sí es responsabilidad de Claude).
- Improvisar credenciales — todas las pide al usuario.
- Pulir visualmente — eso lo hace el usuario con `/polish`.
