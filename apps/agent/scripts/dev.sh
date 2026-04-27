#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

if [ ! -d ".venv" ]; then
  echo "→ Creando virtualenv en .venv"
  python3 -m venv .venv
  source .venv/bin/activate
  pip install --upgrade pip
  pip install -r requirements.txt
else
  source .venv/bin/activate
fi

# Cargar .env de la raíz del monorepo si existe
if [ -f "../../.env" ]; then
  set -a
  # shellcheck disable=SC1091
  source ../../.env
  set +a
fi

PORT="${AGENT_PORT:-8000}"
echo "→ Lanzando agent en :$PORT"
exec uvicorn app.main:app --host 0.0.0.0 --port "$PORT" --reload
