"use client";

import * as React from "react";
import { ThemeProvider as NextThemesProvider } from "next-themes";

/** dark/light toggle (NextThemes). Brand fija a "scuffers" via data-theme en <html>. */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider attribute="class" defaultTheme="light" enableSystem={false}>
      {children}
    </NextThemesProvider>
  );
}
