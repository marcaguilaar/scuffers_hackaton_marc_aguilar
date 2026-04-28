"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "./theme-toggle";

const items = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/incidencias", label: "Incidencias" },
  { href: "/influencers", label: "Influencers" },
  { href: "/resenas", label: "Reseñas" },
  { href: "/voz", label: "Voz" },
];

export function AppNav() {
  const pathname = usePathname();
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background">
      {/* Top utility row — pequeña, hairline, estilo Shopify Scuffers */}
      <div className="container flex h-9 items-center justify-between text-[10px] uppercase tracking-eyebrow text-muted-foreground">
        <span>Operations · Internal</span>
        <span>® EVERYDAY URBAN AESTHETICS</span>
      </div>
      {/* Main row */}
      <div className="container flex h-14 items-center justify-between border-t border-border">
        <div className="flex items-center gap-8">
          <Link href="/" className="flex items-center gap-2 dark:invert" aria-label="Scuffers">
            <Image src="/scuffers/logo.svg" alt="Scuffers" width={120} height={28} priority />
          </Link>
          <nav className="flex items-center gap-1">
            {items.map((it) => {
              const active = pathname === it.href || pathname?.startsWith(it.href + "/");
              return (
                <Link
                  key={it.href}
                  href={it.href}
                  className={cn(
                    "px-3 py-1.5 text-xs font-medium uppercase tracking-upper transition-colors duration-scf ease-scf",
                    active
                      ? "text-foreground ink-underline"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {it.label}
                </Link>
              );
            })}
          </nav>
        </div>
        <ThemeToggle />
      </div>
    </header>
  );
}
