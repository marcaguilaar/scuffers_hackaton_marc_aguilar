"use client";

import * as React from "react";
import { ThemeProvider as NextThemesProvider } from "next-themes";

/**
 * Provider con dos ejes:
 * - dark/light (NextThemes, atributo `class`).
 * - scuffers/saas (custom, atributo `data-theme` en <html>).
 * Scuffers es light por defecto (canvas editorial blanco).
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider attribute="class" defaultTheme="light" enableSystem={false}>
      {children}
    </NextThemesProvider>
  );
}

export type Brand = "scuffers" | "saas";

const BRAND_KEY = "scuffers.brand";

export function useBrand(): [Brand, (b: Brand) => void] {
  const [brand, setBrandState] = React.useState<Brand>("scuffers");

  React.useEffect(() => {
    const stored = (localStorage.getItem(BRAND_KEY) as Brand | null) ?? "scuffers";
    setBrandState(stored);
    document.documentElement.setAttribute("data-theme", stored);
  }, []);

  const setBrand = React.useCallback((b: Brand) => {
    setBrandState(b);
    localStorage.setItem(BRAND_KEY, b);
    document.documentElement.setAttribute("data-theme", b);
  }, []);

  return [brand, setBrand];
}
