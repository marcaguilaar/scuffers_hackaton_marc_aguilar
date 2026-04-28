import { cn } from "@/lib/utils";
import Image from "next/image";

/**
 * Empty state Scuffers: paper background, hairline border, swoosh stamp en
 * la esquina como brand mark. Tono editorial, sin emoji.
 */
export function EmptyState({
  title,
  description,
  cta,
  className,
}: {
  title: string;
  description: string;
  cta?: React.ReactNode;
  icon?: React.ReactNode; // ignorado — Scuffers usa el swoosh como brand mark
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative flex flex-col items-center justify-center border border-border bg-muted/30 px-8 py-16 text-center",
        className
      )}
    >
      <Image
        src="/scuffers/logo-swoosh.svg"
        alt=""
        width={42}
        height={42}
        className="mb-4 opacity-30 dark:invert"
      />
      <h3 className="scf-display text-2xl">{title}</h3>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">{description}</p>
      {cta && <div className="mt-5">{cta}</div>}
    </div>
  );
}
