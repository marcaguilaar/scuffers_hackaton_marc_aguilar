# Scuffers Hackathon Kit

Cableado funcional para hackathon de IA en operaciones de e-commerce de moda. Todo listo: APIs, DB, voz, agente y panel de salud. Para detalles ver [`CLAUDE.md`](./CLAUDE.md).

## Quickstart

```bash
# 1. Variables de entorno
cp .env.example .env
# rellena las claves (mínimo: ANTHROPIC_API_KEY + DATABASE_URL)

# 2. Web
cd apps/web && npm install && npx prisma generate && npx prisma db push
cd ../..

# 3. Agent
cd apps/agent
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cd ../..

# 4. Levantar ambos (en terminales separadas)
npm run dev:web      # http://localhost:3000
npm run dev:agent    # http://localhost:8000

# 5. Verificar
open http://localhost:3000   # 6 tarjetas de health check
```

Si las 6 tarjetas están en verde, todo el cableado funciona y puedes empezar a construir.
