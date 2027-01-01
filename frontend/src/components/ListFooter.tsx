interface ListFooterProps {
  shown: number;
  total: number;
  loading: boolean;
  onLoadMore: () => void;
}

/** Pie de un listado por tandas: "Mostrando X de Y" y "Ver más". */
export function ListFooter({ shown, total, loading, onLoadMore }: ListFooterProps) {
  if (shown === 0) return null;
  return (
    <div className="list-footer">
      <span className="text-muted">
        Mostrando {shown.toLocaleString('es-AR')} de {total.toLocaleString('es-AR')}
      </span>
      {shown < total && (
        <button type="button" onClick={onLoadMore} disabled={loading}>
          {loading ? 'Cargando...' : 'Ver más'}
        </button>
      )}
    </div>
  );
}
