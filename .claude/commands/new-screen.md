---
description: Crea página Next.js con layout estándar y estados loading/empty/error theme-aware
---

Crea una pantalla Next.js nueva en la ruta `$1` (ej: `/inventario`).

Estructura mínima:

1. **Crea `apps/web/src/app$1/page.tsx`** con:
   - Componente server por defecto que recibe params/searchParams si la ruta los lleva.
   - Layout consistente con la landing y el resto de pantallas (header con breadcrumb, container, sección principal).
   - Theme-aware (usa tokens de Tailwind, no colores hardcoded).

2. **Estados explícitos**:
   - **Loading**: usa `loading.tsx` hermano con skeletons en `<Skeleton />` o `animate-pulse`.
   - **Empty**: si la query devuelve 0 resultados, renderiza un `<EmptyState>` con copy útil en español ("No hay X aún. Para añadir...").
   - **Error**: usa `error.tsx` hermano con mensaje claro y botón "Reintentar".

3. **Conexión a datos**:
   - Si lee de DB → usa `prisma` desde `@/lib/prisma`.
   - Si llama al agent → usa fetch a `${env.AGENT_URL}/...`.
   - Si necesita interactividad → marca el componente con `"use client"` y usa Server Actions o API routes.

4. **Añade el link en la home** (`apps/web/src/app/page.tsx`) en la sección "Pantallas" si aún no está.

5. **Verifica**:
   - `npm run dev:web` y abre `http://localhost:3000$1`.
   - Confirma que carga, que el theme switch funciona, y que los 3 estados se ven bien.

Reglas:
- Cableado funcional > pulido visual. El polish lo hace el usuario con `/polish`.
- No inventes datos de muestra hardcoded — léelos de la DB o llámalos al agent.
- Commit con mensaje `feat(web): pantalla $1`.
