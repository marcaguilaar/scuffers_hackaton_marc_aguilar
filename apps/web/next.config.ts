import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  env: {
    NEXT_PUBLIC_AGENT_URL: process.env.NEXT_PUBLIC_AGENT_URL ?? "http://localhost:8000",
  },
  // Next 16 usa Turbopack por defecto. Fijamos la raíz del workspace para
  // evitar que infiera la del usuario y rompa el path tracking en monorepo.
  turbopack: {
    root: path.resolve(__dirname, "../.."),
  },
};

export default nextConfig;
