"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";

export async function generarDraftResena(id: string) {
  const agentUrl = process.env.AGENT_URL ?? "http://localhost:8000";
  const res = await fetch(`${agentUrl}/tools/responder_resena`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ resena_id: id }),
  });
  if (!res.ok) {
    const errBody = await res.text();
    await prisma.resena.update({
      where: { id },
      data: { draftSugerido: `[error: ${res.status}] ${errBody.slice(0, 200)}` },
    });
    revalidatePath("/resenas");
    return;
  }
  const data = await res.json();
  await prisma.resena.update({
    where: { id },
    data: {
      draftSugerido: data.result?.draft ?? null,
      estado: "DRAFT_GENERADO",
      requiereAprobacion: Boolean(data.requiere_aprobacion_humana),
    },
  });
  revalidatePath("/resenas");
}

export async function aprobarResena(id: string, formData: FormData) {
  const respuesta = formData.get("respuesta")?.toString() ?? "";
  await prisma.resena.update({
    where: { id },
    data: {
      respuestaHumana: respuesta,
      estado: "PUBLICADA",
      aprobadoPor: "humano",
      aprobadoAt: new Date(),
      requiereAprobacion: false,
    },
  });
  revalidatePath("/resenas");
}

export async function ignorarResena(id: string) {
  await prisma.resena.update({
    where: { id },
    data: { estado: "IGNORADA", requiereAprobacion: false, aprobadoPor: "humano", aprobadoAt: new Date() },
  });
  revalidatePath("/resenas");
}
