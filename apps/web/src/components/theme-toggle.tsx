"use client";

import { useTheme } from "next-themes";
import { Moon, Sun, Sparkles, LayoutGrid } from "lucide-react";
import { useBrand } from "./theme-provider";
import { cn } from "@/lib/utils";

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const [brand, setBrand] = useBrand();

  return (
    <div className="flex items-center gap-2">
      <div className="flex items-center rounded-md border border-border bg-card p-1 text-xs">
        <button
          onClick={() => setBrand("neod")}
          className={cn(
            "flex items-center gap-1.5 rounded px-2 py-1 transition",
            brand === "neod" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
          )}
          aria-label="Theme NEOD"
        >
          <Sparkles className="h-3 w-3" />
          NEOD
        </button>
        <button
          onClick={() => setBrand("saas")}
          className={cn(
            "flex items-center gap-1.5 rounded px-2 py-1 transition",
            brand === "saas" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
          )}
          aria-label="Theme SaaS"
        >
          <LayoutGrid className="h-3 w-3" />
          SaaS
        </button>
      </div>
      <button
        onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
        className="rounded-md border border-border bg-card p-2 text-muted-foreground transition hover:text-foreground"
        aria-label="Conmutar dark/light"
      >
        {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </button>
    </div>
  );
}
