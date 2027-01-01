import { useEffect, useRef, useState } from 'react';
import { toErrorMessage } from '../components/AsyncState';
import { useToast } from '../components/toast/ToastProvider';

const PAGE_SIZE = 25;
// Tope de pageSize que acepta el backend (500, ver backend/src/utils/pagination.ts).
const MAX_PAGES_PER_REQUEST = 500 / PAGE_SIZE;

export interface Page<T> {
  items: T[];
  total: number;
}

interface PagedListOptions<P> {
  fetchPage: (page: number, pageSize: number) => Promise<P>;
  /** Cuando cambia (busqueda, filtros) la lista vuelve a empezar. */
  filterKey: string;
  errorMessage: string;
}

// Si entro un registro nuevo mientras tanto, las tandas se corren y alguno se repite.
function appendNew<T extends { id: string }>(prev: T[], next: T[]): T[] {
  const seen = new Set(prev.map((item) => item.id));
  return [...prev, ...next.filter((item) => !seen.has(item.id))];
}

/** Listado largo que se trae de a tandas con "Ver más". */
export function usePagedList<T extends { id: string }, P extends Page<T> = Page<T>>({
  fetchPage,
  filterKey,
  errorMessage,
}: PagedListOptions<P>) {
  const toast = useToast();
  const [items, setItems] = useState<T[]>([]);
  const [lastPage, setLastPage] = useState<P | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Solo cuenta la ultima respuesta pedida: una busqueda vieja no pisa a la nueva.
  const requestId = useRef(0);

  // restart: desde cero. more: la tanda siguiente. refresh: vuelve a pedir lo que
  // ya esta en pantalla (tras crear, editar o borrar) sin perder el lugar.
  async function load(mode: 'restart' | 'more' | 'refresh') {
    const current = ++requestId.current;
    const isStale = () => current !== requestId.current;
    if (mode === 'restart') {
      setLoading(true);
      setError(null);
    }
    setLoadingMore(mode === 'more');

    try {
      const pages = { restart: 1, more: page + 1, refresh: Math.min(page, MAX_PAGES_PER_REQUEST) }[mode];
      const data = mode === 'refresh' ? await fetchPage(1, pages * PAGE_SIZE) : await fetchPage(pages, PAGE_SIZE);
      if (isStale()) return;
      setItems((prev) => (mode === 'more' ? appendNew(prev, data.items) : data.items));
      setLastPage(data);
      setPage(pages);
      setError(null);
    } catch (err) {
      if (isStale()) return;
      const message = toErrorMessage(err, errorMessage);
      if (mode === 'restart') setError(message);
      else toast.error(message);
    } finally {
      if (!isStale()) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }

  useEffect(() => {
    load('restart');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey]);

  return {
    items,
    lastPage,
    total: lastPage?.total ?? 0,
    loading,
    loadingMore,
    error,
    refresh: () => load('refresh'),
    loadMore: () => load('more'),
  };
}
