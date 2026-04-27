---
description: Mejora la pantalla actual con skeletons, empty states con copy útil y animaciones sutiles
---

Pule visualmente la pantalla actual (la última que el usuario ha abierto/mencionado, o `$1` si la pasa explícita).

Pasadas a hacer, en este orden:

1. **Skeletons fieles**: si hay `loading.tsx`, asegúrate de que el skeleton imita la forma del contenido real (no es un rectángulo genérico). Usa `animate-pulse` o `animate-pulse-soft`.

2. **Empty states con copy útil**: si hay `<EmptyState>`, revisa el copy. Debe:
   - Explicar qué se vería si hubiera datos.
   - Ofrecer la siguiente acción (botón con CTA, link a docs interno).
   - Tono: humano, en español, breve.

3. **Animaciones sutiles**:
   - Entrada: `animate-fade-in` en el contenedor principal.
   - Hover: transiciones de 150–200ms en cards y buttons (`transition`, `hover:border-primary/40`).
   - Cambios de estado: `transition-colors` no `transition-all`.

4. **Spacing y jerarquía**:
   - Eyebrows en uppercase + tracking-wider para etiquetas de sección.
   - Heading principal grande con `tracking-tight`.
   - Espaciado vertical consistente con `space-y-{4,6,8}`.

5. **Theme audit**: cambia entre NEOD y SaaS, dark y light. Confirma que nada queda ilegible.

6. **Estados HITL** (si la pantalla tiene aprobaciones): el badge "requiere aprobación" debe destacar con `bg-yellow-500/10 text-yellow-600 dark:text-yellow-400`.

7. **Performance**: si hay listas largas, considera `Suspense` boundaries por sección.

NO hagas:
- Cambios al cableado de datos.
- Refactor de lógica.
- Renombrados.

Commit con mensaje `polish: <pantalla>`.
