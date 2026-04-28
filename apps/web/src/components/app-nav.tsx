"use client";

import Link from "next/link";
import Image from "next/image";
import { ThemeToggle } from "./theme-toggle";

export function AppNav() {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background">
      {/* Top utility row — Scuffers-style strip */}
      <div className="container flex h-9 items-center justify-between text-[10px] uppercase tracking-eyebrow text-muted-foreground">
        <span>Operations · Internal · UDIA × ESIC</span>
        <span>® EVERYDAY URBAN AESTHETICS</span>
      </div>
      {/* Main row — solo brand mark + tema */}
      <div className="container flex h-14 items-center justify-between border-t border-border">
        <Link href="/dashboard" className="flex items-center gap-3 dark:invert" aria-label="Scuffers AI Ops Tower">
          <Image src="/scuffers/logo.svg" alt="Scuffers" width={140} height={23} priority />
          <span className="hidden text-[11px] uppercase tracking-eyebrow text-muted-foreground md:inline">
            · AI Ops Tower
          </span>
        </Link>
        <ThemeToggle />
      </div>
    </header>
  );
}
