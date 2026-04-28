import type { Metadata } from "next";
import { Oswald, Inter } from "next/font/google";
import { ThemeProvider } from "@/components/theme-provider";
import { AppNav } from "@/components/app-nav";
import { DemoOverlay } from "@/components/demo-overlay";
import { CopilotDrawer } from "@/components/copilot-drawer";
import "./globals.css";

const display = Oswald({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-display",
  display: "swap",
});

const body = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-body",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Scuffers · Operations",
  description: "® EVERYDAY URBAN AESTHETICS",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="es"
      suppressHydrationWarning
      data-theme="scuffers"
      className={`${display.variable} ${body.variable}`}
    >
      <body className="font-sans bg-background text-foreground">
        <ThemeProvider>
          <AppNav />
          {children}
          <CopilotDrawer />
          <DemoOverlay />
        </ThemeProvider>
      </body>
    </html>
  );
}
