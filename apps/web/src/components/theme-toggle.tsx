"use client";

import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { useBrand } from "./theme-provider";
import { cn } from "@/lib/utils";

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const [brand, setBrand] = useBrand();

  return (
    <div className="flex items-center gap-3">
      <div className="flex items-center border border-border text-[10px] font-medium uppercase tracking-eyebrow">
        <button
          onClick={() => setBrand("scuffers")}
          className={cn(
            "px-3 py-1.5 transition-colors duration-scf ease-scf",
            brand === "scuffers" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
          )}
          aria-label="Theme Scuffers"
        >
          Scuffers
        </button>
        <button
          onClick={() => setBrand("saas")}
          className={cn(
            "border-l border-border px-3 py-1.5 transition-colors duration-scf ease-scf",
            brand === "saas" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
          )}
          aria-label="Theme SaaS"
        >
          SaaS
        </button>
      </div>
      <button
        onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
        className="border border-border bg-background p-2 text-muted-foreground transition-colors duration-scf ease-scf hover:text-foreground"
        aria-label="Toggle dark/light"
      >
        {theme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
      </button>
    </div>
  );
}
