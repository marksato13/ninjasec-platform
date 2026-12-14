import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "./button";

type PaginationProps = {
  page: number;
  pageSize: number;
  total: number;
  onChange: (page: number) => void;
};

export function Pagination({ page, pageSize, total, onChange }: PaginationProps) {
  if (total <= pageSize) return null;
  const offset = (page - 1) * pageSize;
  return (
    <nav aria-label="Paginación" className="pagination">
      <span aria-live="polite">{offset + 1}–{Math.min(offset + pageSize, total)} de {total}</span>
      <Button variant="icon" aria-label="Página anterior" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        <ChevronLeft size={18} aria-hidden="true" />
      </Button>
      <Button variant="icon" aria-label="Página siguiente" disabled={offset + pageSize >= total} onClick={() => onChange(page + 1)}>
        <ChevronRight size={18} aria-hidden="true" />
      </Button>
    </nav>
  );
}
