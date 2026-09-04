import * as React from "react";

export const LIST_PAGE_SIZE = 50;

/**
 * Paginação de lista (50 por página). O mesmo gancho de Serviços, Clientes
 * e Super Admin: fatia o array já filtrado e volta pra 1 quando a busca/filtro muda.
 */
export function useListPagination<T>(items: T[], resetKey: unknown) {
  const [page, setPage] = React.useState(1);
  const totalPages = Math.max(1, Math.ceil(items.length / LIST_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = items.slice(
    (safePage - 1) * LIST_PAGE_SIZE,
    safePage * LIST_PAGE_SIZE,
  );

  React.useEffect(() => {
    setPage(1);
  }, [resetKey]);

  return {
    page: safePage,
    totalPages,
    pageItems,
    setPage,
    total: items.length,
    showPager: items.length > LIST_PAGE_SIZE,
  };
}
