"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";

export async function aprobarIncidencia(id: string, formData: FormData) {
  const respuesta = formData.get("respuesta")?.toString() ?? "";
  await prisma.incidencia.update({
    where: { id },
    data: {
      respuestaHumana: respuesta || undefined,
      aprobadoPor: "humano",
      aprobadoAt: new Date(),
      estado: "RESPONDIDA",
      requiereAprobacion: false,
    },
  });
  revalidatePath("/incidencias");
}

export async function rechazarIncidencia(id: string) {
  await prisma.incidencia.update({
    where: { id },
    data: { estado: "ESCALADA", requiereAprobacion: false, aprobadoPor: "humano", aprobadoAt: new Date() },
  });
  revalidatePath("/incidencias");
}

export async function generarDraft(id: string) {
  // Llama al agent para generar un draft con triage_incidencia
  const inc = await prisma.incidencia.findUnique({ where: { id } });
  if (!inc) return;

  const agentUrl = process.env.AGENT_URL ?? "http://localhost:8000";
  const res = await fetch(`${agentUrl}/tools/triage_incidencia`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mensaje: inc.mensaje, cliente_id: inc.clienteId ?? undefined }),
  });

  if (!res.ok) {
    const errBody = await res.text();
    await prisma.incidencia.update({
      where: { id },
      data: { draftSugerido: `[error generando draft: ${res.status}] ${errBody.slice(0, 200)}` },
    });
    revalidatePath("/incidencias");
    return;
  }

  const data = await res.json();
  await prisma.incidencia.update({
    where: { id },
    data: {
      categoria: data.result?.categoria ?? inc.categoria,
      severidad: data.result?.severidad ?? inc.severidad,
      draftSugerido: data.result?.accion_sugerida ?? null,
      requiereAprobacion: Boolean(data.requiere_aprobacion_humana),
      estado: "TRIAGE_AUTO",
    },
  });
  revalidatePath("/incidencias");
}
