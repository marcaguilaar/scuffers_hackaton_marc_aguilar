import { AppNav } from "@/components/app-nav";
import { DemoOverlay } from "@/components/demo-overlay";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <AppNav />
      <main className="container py-8">{children}</main>
      <DemoOverlay />
    </div>
  );
}
