---
description: Commit, push, espera a Vercel, abre la URL
---

Despliega los cambios actuales. Pasos:

1. **Verifica estado git**:
   ```bash
   git status
   git diff
   ```
   Si hay cambios sin commitear, prepara un commit con mensaje descriptivo (formato: `<tipo>(<scope>): <qué>` — `feat(web): ...`, `fix(agent): ...`, `polish: ...`).

2. **Pre-flight local**:
   ```bash
   cd apps/web && npm run build
   ```
   Si rompe, **para** y arregla antes de pushear.

3. **Commit + push**:
   ```bash
   git add -A
   git commit -m "<mensaje>"
   git push
   ```

4. **Vercel auto-deploy**:
   - Espera a que Vercel termine. Usa `vercel ls --token=$VERCEL_TOKEN` o la web.
   - Cuando esté ready, abre la URL pública con `open <url>`.

5. **Railway** (si los cambios tocan `apps/agent/`):
   - Trigger redeploy: `railway up --service=agent` o vía dashboard.
   - Verifica `/health` de la URL pública.

6. **Health check post-deploy**:
   - Abre la landing en producción.
   - Confirma las 6 tarjetas en verde.
   - Si alguna está roja, debug ANTES de seguir.

Reglas:
- Nunca uses `--no-verify` para saltar pre-commit hooks.
- Si Vercel falla, lee los logs antes de intentar de nuevo.
- Si tocas envs en producción, documenta el cambio en el commit.
