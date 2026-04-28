import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    container: {
      center: true,
      padding: "1.5rem",
      screens: { "2xl": "1440px" }, // Scuffers max
    },
    extend: {
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        muted: { DEFAULT: "hsl(var(--muted))", foreground: "hsl(var(--muted-foreground))" },
        card: { DEFAULT: "hsl(var(--card))", foreground: "hsl(var(--card-foreground))" },
        popover: { DEFAULT: "hsl(var(--popover))", foreground: "hsl(var(--popover-foreground))" },
        primary: { DEFAULT: "hsl(var(--primary))", foreground: "hsl(var(--primary-foreground))" },
        secondary: { DEFAULT: "hsl(var(--secondary))", foreground: "hsl(var(--secondary-foreground))" },
        accent: { DEFAULT: "hsl(var(--accent))", foreground: "hsl(var(--accent-foreground))" },
        destructive: { DEFAULT: "hsl(var(--destructive))", foreground: "hsl(var(--destructive-foreground))" },
        success: { DEFAULT: "hsl(var(--success))", foreground: "hsl(var(--success-foreground))" },

        // Scuffers drop accents — utilities scf-{name}
        scf: {
          black: "hsl(var(--scf-black))",
          white: "hsl(var(--scf-white))",
          paper: "hsl(var(--scf-paper))",
          ink: "hsl(var(--scf-ink))",
          burgundy: "hsl(var(--scf-burgundy))",
          navy: "hsl(var(--scf-navy))",
          butter: "hsl(var(--scf-butter))",
          pink: "hsl(var(--scf-pink))",
          "pink-hot": "hsl(var(--scf-pink-hot))",
          "dark-green": "hsl(var(--scf-dark-green))",
          olive: "hsl(var(--scf-olive))",
          camel: "hsl(var(--scf-camel))",
          orange: "hsl(var(--scf-orange))",
          mustard: "hsl(var(--scf-mustard))",
          ecru: "hsl(var(--scf-ecru))",
          chocolate: "hsl(var(--scf-chocolate))",
        },
      },
      borderRadius: {
        // Scuffers: aggressively flat. radius 0 by default.
        lg: "var(--radius)",
        md: "var(--radius)",
        sm: "var(--radius)",
        none: "0",
      },
      fontFamily: {
        sans: ["var(--font-body)", "Inter", "ui-sans-serif", "system-ui"],
        mono: ["ui-monospace", "JetBrains Mono", "Menlo"],
        display: ["var(--font-display)", "Oswald", "Archivo Narrow", "sans-serif"],
      },
      letterSpacing: {
        eyebrow: "0.12em",
        upper: "0.05em",
      },
      transitionTimingFunction: {
        scf: "cubic-bezier(0.2, 0, 0, 1)",
      },
      transitionDuration: {
        scf: "200ms",
      },
      keyframes: {
        "fade-in": { from: { opacity: "0" }, to: { opacity: "1" } },
        "pulse-soft": {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0.6" },
        },
      },
      animation: {
        "fade-in": "fade-in 200ms cubic-bezier(0.2, 0, 0, 1)",
        "pulse-soft": "pulse-soft 1.6s ease-in-out infinite",
      },
      boxShadow: {
        // Scuffers es esencialmente sin sombras. Solo overlays.
        none: "none",
        overlay: "0 8px 32px rgba(0,0,0,0.18)",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
};

export default config;
