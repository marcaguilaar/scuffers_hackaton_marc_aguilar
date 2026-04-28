import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/* Badges Scuffers: planos, sin pill, UPPERCASE letterspaced.
   Patrón "NEW IN" del DS: solo texto, sin fondo, ink color. */

const badgeVariants = cva(
  "inline-flex items-center px-2 py-0.5 text-[10px] font-medium uppercase tracking-eyebrow",
  {
    variants: {
      variant: {
        default: "border border-foreground bg-transparent text-foreground",
        new: "border-0 bg-transparent text-foreground", // NEW IN style — letras sueltas
        solid: "border border-transparent bg-foreground text-background",
        secondary: "border border-transparent bg-secondary text-secondary-foreground",
        outline: "border border-border bg-transparent text-foreground",
        warning: "border border-scf-mustard bg-transparent text-scf-mustard",
        destructive: "border border-destructive bg-transparent text-destructive",
        success: "border border-success bg-transparent text-success",
        accent: "border border-accent bg-transparent text-accent",
      },
    },
    defaultVariants: { variant: "default" },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant, className }))} {...props} />;
}
