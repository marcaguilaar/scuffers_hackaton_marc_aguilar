import Link from "next/link";
import Image from "next/image";
import { HealthCard } from "@/components/health-card";
import { ThemeToggle } from "@/components/theme-toggle";

const checks = [
  { title: "Anthropic", subtitle: "Claude Sonnet 4.6 · Haiku 4.5", endpoint: "/api/health/anthropic" },
  { title: "OpenRouter", subtitle: "Gemini 2.5 Flash · Fallback LLM", endpoint: "/api/health/openai" },
  { title: "Deepgram", subtitle: "Speech-to-text · Español", endpoint: "/api/health/deepgram" },
  { title: "ElevenLabs", subtitle: "Text-to-speech", endpoint: "/api/health/elevenlabs" },
  { title: "Postgres", subtitle: "Prisma · Local / Neon", endpoint: "/api/health/db" },
  { title: "Agent", subtitle: "FastAPI · LangGraph", endpoint: "/api/health/agent" },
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
        <div className="container flex h-9 items-center justify-between text-[10px] uppercase tracking-eyebrow text-muted-foreground">
          <span>Operations · Internal</span>
          <span>® EVERYDAY URBAN AESTHETICS</span>
        </div>
        <div className="container flex h-16 items-center justify-between border-t border-border">
          <Link href="/" className="flex items-center gap-2 dark:invert" aria-label="Scuffers">
            <Image src="/scuffers/logo.svg" alt="Scuffers" width={140} height={32} priority />
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <section className="border-b border-border">
        <div className="container py-16 md:py-24">
          <p className="scf-eyebrow">Hackathon Kit · Panel de salud</p>
          <h1 className="scf-display mt-3 text-5xl md:text-7xl">
            If everything is green<br />you build, not configure.
          </h1>
          <p className="mt-5 max-w-xl text-sm text-muted-foreground">
            Cada tarjeta es una llamada real a la API correspondiente. Click para reintentar.
            El kit funciona con Gemini 2.5 Flash vía OpenRouter (Anthropic OFF intencionalmente).
          </p>
        </div>
      </section>

      <section className="border-b border-border">
        <div className="container py-12">
          <div className="mb-6 flex items-baseline justify-between">
            <p className="scf-eyebrow">Health checks</p>
            <p className="scf-eyebrow text-muted-foreground">{checks.length} services</p>
          </div>
          <div className="grid grid-cols-1 gap-[2px] md:grid-cols-2 lg:grid-cols-3">
            {checks.map((c) => (
              <HealthCard key={c.title} {...c} />
            ))}
          </div>
        </div>
      </section>

      <section>
        <div className="container py-12">
          <p className="scf-eyebrow mb-6">Pantallas</p>
          <div className="grid grid-cols-1 gap-[2px] md:grid-cols-2 lg:grid-cols-5">
            {apps.map((a) => (
              <Link
                key={a.href}
                href={a.href}
                className="group flex flex-col gap-1 border border-border bg-card p-5 transition-colors duration-scf ease-scf hover:bg-muted/40"
              >
                <span className="font-display text-base font-semibold uppercase tracking-upper">
                  {a.label}
                </span>
                <span className="text-[11px] uppercase tracking-eyebrow text-muted-foreground">
                  {a.desc}
                </span>
                <span className="mt-2 text-[11px] uppercase tracking-eyebrow text-foreground opacity-0 transition-opacity group-hover:opacity-100">
                  → Abrir
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <footer className="mt-16 bg-foreground py-12 text-background">
        <div className="container flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Image
              src="/scuffers/logo-swoosh.svg"
              alt=""
              width={28}
              height={28}
              className="invert"
            />
            <span className="text-[10px] uppercase tracking-eyebrow opacity-70">
              ® Everyday Urban Aesthetics · Hackathon Kit · Confidential 2026
            </span>
          </div>
          <span className="text-[10px] uppercase tracking-eyebrow opacity-70">v0.1.0</span>
        </div>
      </footer>
    </main>
  );
}
