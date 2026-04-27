"use client";

import * as React from "react";
import { ThemeProvider as NextThemesProvider } from "next-themes";

/**
 * Provider con dos ejes:
 * - dark/light (NextThemes, atributo `class`)
 * - neod/saas (custom, atributo `data-theme` en <html>)
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider attribute="class" defaultTheme="dark" enableSystem={false}>
      {children}
    </NextThemesProvider>
  );
}

export type Brand = "neod" | "saas";

const BRAND_KEY = "scuffers.brand";

export function useBrand(): [Brand, (b: Brand) => void] {
  const [brand, setBrandState] = React.useState<Brand>("neod");

  React.useEffect(() => {
    const stored = (localStorage.getItem(BRAND_KEY) as Brand | null) ?? "neod";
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
