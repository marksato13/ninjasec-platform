"use client";

// Base: shadcn/ui Accordion (Radix). Teclado y ARIA los pone Radix.
import * as Primitive from "@radix-ui/react-accordion";
import { ChevronDown } from "lucide-react";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

export const Accordion = Primitive.Root;

export function AccordionItem({ className, ...props }: ComponentProps<typeof Primitive.Item>) {
  return <Primitive.Item className={cn("border-0 border-t border-solid border-border", className)} {...props} />;
}

export function AccordionTrigger({ className, children, ...props }: ComponentProps<typeof Primitive.Trigger>) {
  return (
    <Primitive.Header className="m-0 flex">
      <Primitive.Trigger
        className={cn(
          "group flex min-h-11 flex-1 cursor-pointer items-center justify-between gap-3 border-0 bg-transparent p-0 text-left text-sm font-medium text-foreground",
          className,
        )}
        {...props}
      >
        {children}
        <ChevronDown size={16} aria-hidden="true" className="shrink-0 group-data-[state=open]:rotate-180" />
      </Primitive.Trigger>
    </Primitive.Header>
  );
}

export function AccordionContent({ className, ...props }: ComponentProps<typeof Primitive.Content>) {
  return <Primitive.Content className={cn("pb-2 text-sm", className)} {...props} />;
}
