import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { LIST_PAGE_SIZE } from "@/hooks/use-list-pagination";

export function ListPagination({
  page,
  totalPages,
  total,
  onPage,
}: {
  page: number;
  totalPages: number;
  total: number;
  onPage: (page: number) => void;
}) {
  const from = (page - 1) * LIST_PAGE_SIZE + 1;
  const to = Math.min(page * LIST_PAGE_SIZE, total);
  const btnStyle = (disabled: boolean): React.CSSProperties => ({
    height: 28,
    padding: "0 10px",
    borderRadius: "var(--radius-pill)",
    border: "1px solid var(--border-strong)",
    background: "var(--bg-surface)",
    color: disabled ? "var(--text-muted)" : "var(--text-primary)",
    fontSize: 12,
    fontWeight: 500,
    cursor: disabled ? "default" : "pointer",
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
  });
  return (
    <div
      className="flex items-center justify-between"
      style={{
        padding: "10px 14px",
        borderTop: "1px solid var(--border)",
        fontSize: 12,
        color: "var(--text-muted)",
      }}
    >
      <span>
        {from}–{to} de {total}
      </span>
      <div className="flex items-center" style={{ gap: 6 }}>
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
          style={btnStyle(page <= 1)}
        >
          <ChevronLeft size={14} />
          Anterior
        </button>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPage(page + 1)}
          style={btnStyle(page >= totalPages)}
        >
          Próxima
          <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}
