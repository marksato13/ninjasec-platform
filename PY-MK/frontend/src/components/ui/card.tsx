// Base: shadcn/ui Card, con los colores de los temas de Ninja Tech.
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

export function Card({ className, ...props }: ComponentProps<"section">) {
  return <section className={cn("min-w-0 rounded-2xl border border-solid border-border bg-card p-5 text-card-foreground", className)} {...props} />;
}

export function CardHeader({ className, ...props }: ComponentProps<"header">) {
  return <header className={cn("mb-4 grid gap-1", className)} {...props} />;
}

export function CardTitle({ className, children, ...props }: ComponentProps<"h3">) {
  return <h3 className={cn("m-0 text-base font-semibold", className)} {...props}>{children}</h3>;
}

export function CardDescription({ className, ...props }: ComponentProps<"p">) {
  return <p className={cn("m-0 text-sm text-muted-foreground", className)} {...props} />;
}
