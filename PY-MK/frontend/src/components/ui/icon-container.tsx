import type { LucideIcon } from "lucide-react";

export function IconContainer({ icon: Icon, large = false }: { icon: LucideIcon; large?: boolean }) {
  return (
    <span className="icon-container" data-large={large} aria-hidden="true">
      <Icon size={large ? 24 : 20} strokeWidth={1.75} />
    </span>
  );
}
