"use client";

import { Network, Package, ShieldCheck, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { ServiceItem } from "@/lib/api";
import { Button } from "./button";
import { DropdownMenu } from "./dropdown-menu";
import { IconContainer } from "./icon-container";
import { Modal } from "./modal";

type ServiceCardProps = {
  service: ServiceItem;
  children: ReactNode;
  provider?: ReactNode;
  onDelete?: () => void;
};

export function ServiceCard({ service, children, provider, onDelete }: ServiceCardProps) {
  const [details, setDetails] = useState(false);
  const category = service.category || "";
  const icon = /security|segur|soc|audit|pentest/i.test(category) ? ShieldCheck : /network|red/i.test(category) ? Network : Package;
  const summary = service.summary?.trim();
  const description = service.description?.trim();
  const price = service.price_label?.trim() || "Precio a consultar";

  return (
    <article className="card service-card">
      <div className="card-header">
        <IconContainer icon={icon} />
        <div className="card-title flex-1">
          <h3>{service.title}</h3>
          <div className="card-tags">
            {category && <span className="badge">{category}</span>}
            {provider}
          </div>
        </div>
        {onDelete && (
          <DropdownMenu label={"Acciones de " + service.title}>
            <button type="button" className="danger-action" onClick={onDelete}><Trash2 size={16} aria-hidden="true" />Eliminar</button>
          </DropdownMenu>
        )}
      </div>
      {(summary || description) && <p className="card-copy line-clamp-3">{summary || description}</p>}
      <div className="card-actions">
        <span className="service-price">{price}</span>
        <Button variant="link" aria-haspopup="dialog" onClick={() => setDetails(true)}>Ver detalles</Button>
        {children}
      </div>
      <Modal isOpen={details} title={service.title} onClose={() => setDetails(false)} size="simple">
        {category && <span className="card-copy">{category}</span>}
        {summary && <p className="whitespace-pre-line">{summary}</p>}
        {description && description !== summary && <p className="whitespace-pre-line">{description}</p>}
        <strong>{price}</strong>
      </Modal>
    </article>
  );
}
