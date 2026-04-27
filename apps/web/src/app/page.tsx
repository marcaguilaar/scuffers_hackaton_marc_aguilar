import Link from "next/link";
import { HealthCard } from "@/components/health-card";
import { ThemeToggle } from "@/components/theme-toggle";

const checks = [
  { title: "Anthropic", subtitle: "Claude Sonnet 4.6 · Haiku 4.5", endpoint: "/api/health/anthropic" },
  { title: "OpenAI / OpenRouter", subtitle: "Fallback LLM · OFF por defecto", endpoint: "/api/health/openai" },
  { title: "Deepgram", subtitle: "Speech-to-text · español", endpoint: "/api/health/deepgram" },
  { title: "ElevenLabs", subtitle: "Text-to-speech · voz Scuffers", endpoint: "/api/health/elevenlabs" },
  { title: "Postgres", subtitle: "Prisma · DB local/Neon", endpoint: "/api/health/db" },
  { title: "Agent (Python)", subtitle: "FastAPI · LangGraph", endpoint: "/api/health/agent" },
];

const apps = [
  { href: "/dashboard", label: "Dashboard", desc: "KPIs · estado del negocio" },
  { href: "/incidencias", label: "Incidencias", desc: "Cola HITL · triage de soporte" },
  { href: "/influencers", label: "Influencers", desc: "Ranking por presupuesto" },
  { href: "/resenas", label: "Reseñas", desc: "Drafts con aprobación" },
  { href: "/voz", label: "Voz", desc: "Push-to-talk · STT/TTS" },
];

export default function Page() {
  return (
    <main className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="container flex items-center justify-between py-5">
          <div className="flex items-center gap-3">
            <div className="h-8 w-8 rounded-md bg-primary" />
            <div>
              <h1 className="display-xl text-xl">Scuffers · Kit</h1>
              <p className="text-xs text-muted-foreground">Panel de salud del cableado</p>
            </div>
          </div>
          <ThemeToggle />
        </div>
      </header>

      <section className="container space-y-4 py-10">
        <div>
          <h2 className="text-sm font-medium uppercase tracking-wider text-muted-foreground">Health checks</h2>
          <p className="mt-1 text-2xl font-semibold tracking-tight">
            Si las 6 tarjetas están en verde, todo está cableado.
          </p>
          <p className="mt-1 text-sm text-muted-foreground">Click en cualquier tarjeta para reintentar.</p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {checks.map((c) => (
            <HealthCard key={c.title} {...c} />
          ))}
        </div>
      </section>

      <section className="container space-y-4 pb-16">
        <h2 className="text-sm font-medium uppercase tracking-wider text-muted-foreground">Pantallas</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {apps.map((a) => (
            <Link
              key={a.href}
              href={a.href}
              className="group rounded-lg border border-border bg-card p-4 transition hover:border-primary/40"
            >
              <div className="font-medium">{a.label}</div>
              <div className="mt-1 text-xs text-muted-foreground">{a.desc}</div>
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
