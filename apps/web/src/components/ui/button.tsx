import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/**
 * Botones Scuffers: planos, 1px solid border, UPPERCASE, sin radius.
 * - default: ink fill, white text.
 * - ghost: transparent, ink text con borde ink.
 * - outline: idéntico a ghost (alias).
 * - destructive: rojo error sobre blanco.
 *
 * Hover invierte: default → ghost; ghost → default.
 */
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium uppercase tracking-upper transition-colors duration-scf ease-scf focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default:
          "border border-foreground bg-foreground text-background hover:bg-background hover:text-foreground",
        ghost:
          "border border-foreground bg-transparent text-foreground hover:bg-foreground hover:text-background",
        outline:
          "border border-border bg-transparent text-foreground hover:bg-secondary",
        secondary:
          "border border-transparent bg-secondary text-secondary-foreground hover:bg-muted",
        destructive:
          "border border-destructive bg-destructive text-destructive-foreground hover:bg-background hover:text-destructive",
        link:
          "border-0 bg-transparent text-foreground underline-offset-4 hover:underline px-0",
      },
      size: {
        default: "h-10 px-5 text-xs",
        sm: "h-8 px-3.5 text-[11px]",
        lg: "h-12 px-7 text-sm",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
  }
);
Button.displayName = "Button";
