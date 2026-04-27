---
description: Añade un tool nuevo siguiendo el patrón de los 5 existentes
---

Crea un tool nuevo del agente llamado `$1` (en snake_case, español).

Sigue exactamente el patrón de los 5 tools existentes en `apps/agent/app/tools/`:

1. **Crea `apps/agent/app/tools/$1.py`** con:
   - Una función `run(input: <Pydantic model>) -> <Pydantic model>` que es el "core" del tool.
   - El modelo de entrada y salida en el mismo fichero.
   - El output siempre incluye `requiere_aprobacion_humana: bool` y opcionalmente `motivo: str`.
   - Documenta cuándo el tool pide humano.

2. **Registra el tool como nodo del grafo** en `apps/agent/app/graph.py` siguiendo el patrón de los nodos existentes.

3. **Expón el endpoint** `POST /tools/$1` en `apps/agent/app/routes/tools.py` para poder probarlo aislado. La ruta debe parsear el input, llamar a `run`, y devolver el output JSON.

4. **Añade la entrada al CLAUDE.md** en la sección "Los 5 tools del agente" extendiéndola.

5. **Verifica** levantando el agent (`npm run dev:agent`) y haciendo una llamada de prueba con `curl` al endpoint.

Reglas:
- No inventes lógica de negocio que no esté en el brief.
- Cumple con el contrato `{ result, requiere_aprobacion_humana, motivo? }`.
- Si necesitas un nuevo prompt para Claude, pónlo en `apps/agent/app/prompts/<tool>.py` con un docstring claro.
- Commit con mensaje `feat(agent): tool $1`.
