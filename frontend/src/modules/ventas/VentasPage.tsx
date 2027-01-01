import { useEffect, useState } from 'react';
import {
  crearVentaRequest,
  listVentasRequest,
  type ListVentasFiltros,
  type VentasPagina,
} from './ventas.api';
import { VentaForm } from './VentaForm';
import type { Venta } from './ventas.types';
import type { CrearVentaInput } from './ventas.api';
import {
  cancelarMerchPedidoRequest,
  listMerchPendientesRequest,
  marcarMerchEntregadoRequest,
  type MerchPedido,
} from './merchPendientes.api';
import { listArticulosRequest } from '../articulos/articulos.api';
import type { Articulo } from '../articulos/articulos.types';
import { formatCurrency, formatDate, toLocalIso } from '../../lib/format';
import { usePagedList } from '../../lib/usePagedList';
import { ListFooter } from '../../components/ListFooter';
import { EmptyState, ErrorState, PageSkeleton, toErrorMessage } from '../../components/AsyncState';
import { useToast } from '../../components/toast/ToastProvider';
import { useConfirm } from '../../components/confirm/ConfirmProvider';

function fechaHora(iso: string) {
  return `${formatDate(toLocalIso(new Date(iso)))} ${new Date(iso).toLocaleTimeString('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
}

export function VentasPage() {
  const toast = useToast();
  const confirmAction = useConfirm();
  const [articulos, setArticulos] = useState<Articulo[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [filtros, setFiltros] = useState<ListVentasFiltros>({});
  const [filtrosAplicados, setFiltrosAplicados] = useState<ListVentasFiltros>({});
  const historial = usePagedList<Venta, VentasPagina>({
    fetchPage: (page, pageSize) => listVentasRequest(filtrosAplicados, page, pageSize),
    filterKey: JSON.stringify(filtrosAplicados),
    errorMessage: 'No se pudieron cargar las ventas.',
  });
  const ventas = historial.items;
  const [pedidosMerch, setPedidosMerch] = useState<MerchPedido[]>([]);
  const [merchError, setMerchError] = useState<string | null>(null);

  async function loadPedidosMerch() {
    setMerchError(null);
    try {
      setPedidosMerch(await listMerchPendientesRequest());
    } catch (err) {
      setMerchError(toErrorMessage(err, 'No se pudieron cargar los pedidos de merch pendientes.'));
    }
  }

  useEffect(() => {
    loadPedidosMerch();
    listArticulosRequest()
      .then(setArticulos)
      .catch(() => setArticulos([]));
  }, []);

  async function handleCreate(values: CrearVentaInput) {
    await crearVentaRequest(values);
    setShowForm(false);
    await historial.refresh();
  }

  async function handleEntregarMerch(id: string) {
    try {
      await marcarMerchEntregadoRequest(id);
      loadPedidosMerch();
      await historial.refresh();
    } catch (err) {
      toast.error(toErrorMessage(err, 'No se pudo entregar el pedido.'));
    }
  }

  async function handleCancelarMerch(id: string) {
    if (
      !(await confirmAction({
        title: 'Cancelar pedido',
        message: 'El stock reservado se devuelve.',
        confirmLabel: 'Cancelar pedido',
        danger: true,
      }))
    )
      return;
    try {
      await cancelarMerchPedidoRequest(id);
      loadPedidosMerch();
    } catch (err) {
      toast.error(toErrorMessage(err, 'No se pudo cancelar el pedido.'));
    }
  }

  return (
    <div>
      <div className="page-header">
        <h1>Ventas</h1>
        {!showForm && (
          <button type="button" onClick={() => setShowForm(true)}>
            Nueva venta
          </button>
        )}
      </div>

      {showForm && <VentaForm onSubmit={handleCreate} onCancel={() => setShowForm(false)} />}

      <h2>Pedidos de merch pendientes de retiro</h2>
      {merchError ? (
        <ErrorState message={merchError} />
      ) : (
        <div
          className="table-wrap table-wrap--cards table-wrap--compact"
          style={{ marginBottom: '1.5rem' }}
        >
          <table className="data-table">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Cliente</th>
                <th>Teléfono</th>
                <th>Artículos</th>
                <th>Total</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {pedidosMerch.map((pedido) => (
                <tr key={pedido.id}>
                  <td className="cell-meta">{fechaHora(pedido.fecha)}</td>
                  <td className="cell-title">{pedido.clienteNombre ?? '-'}</td>
                  <td className="cell-meta">{pedido.clienteTelefono ?? '-'}</td>
                  <td className="cell-meta">
                    {pedido.items
                      .map((item) => `${item.articuloNombre} x${item.cantidad}`)
                      .join(', ')}
                  </td>
                  <td className="cell-value">{formatCurrency(pedido.total)}</td>
                  <td className="data-table-actions">
                    <button type="button" onClick={() => handleEntregarMerch(pedido.id)}>
                      Entregar
                    </button>
                    <button type="button" onClick={() => handleCancelarMerch(pedido.id)}>
                      Cancelar
                    </button>
                  </td>
                </tr>
              ))}
              {pedidosMerch.length === 0 && (
                <tr>
                  <td colSpan={6}>
                    <EmptyState message="No hay pedidos de merch pendientes de retiro." />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <h2>Ventas cobradas</h2>
      <div className="stat-row">
        <div className="stat-tile">
          <span className="stat-label">Ventas registradas</span>
          <span className="stat-value">{historial.total.toLocaleString('es-AR')}</span>
        </div>
        <div className="stat-tile">
          <span className="stat-label">Total vendido</span>
          <span className="stat-value">
            {formatCurrency(historial.lastPage?.totalVendido ?? 0)}
          </span>
        </div>
      </div>

      <div className="client-form" style={{ marginBottom: '1rem' }}>
        <label htmlFor="fechaDesde">Desde</label>
        <input
          id="fechaDesde"
          type="date"
          value={filtros.fechaDesde ?? ''}
          onChange={(e) =>
            setFiltros((prev) => ({ ...prev, fechaDesde: e.target.value || undefined }))
          }
        />
        <label htmlFor="fechaHasta">Hasta</label>
        <input
          id="fechaHasta"
          type="date"
          value={filtros.fechaHasta ?? ''}
          onChange={(e) =>
            setFiltros((prev) => ({ ...prev, fechaHasta: e.target.value || undefined }))
          }
        />
        <label htmlFor="articuloFiltro">Artículo</label>
        <select
          id="articuloFiltro"
          value={filtros.articuloId ?? ''}
          onChange={(e) =>
            setFiltros((prev) => ({ ...prev, articuloId: e.target.value || undefined }))
          }
        >
          <option value="">Todos</option>
          {articulos.map((articulo) => (
            <option key={articulo.id} value={articulo.id}>
              {articulo.nombre}
            </option>
          ))}
        </select>
        <button type="button" onClick={() => setFiltrosAplicados(filtros)}>
          Filtrar
        </button>
      </div>

      {historial.loading ? (
        <PageSkeleton />
      ) : historial.error ? (
        <ErrorState message={historial.error} />
      ) : (
        <>
          <div className="table-wrap table-wrap--cards table-wrap--compact">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Cliente</th>
                  <th>Vendedor</th>
                  <th>Artículos</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {ventas.map((venta) => (
                  <tr key={venta.id}>
                    <td className="cell-meta">{fechaHora(venta.fecha)}</td>
                    <td className="cell-title">{venta.clienteNombre ?? 'Mostrador'}</td>
                    <td className={venta.vendedorNombre ? 'cell-meta' : 'cell-meta cell-empty'}>
                      {venta.vendedorNombre ?? '-'}
                    </td>
                    <td className="cell-meta">
                      {venta.items
                        .map((item) => `${item.articuloNombre} x${item.cantidad}`)
                        .join(', ')}
                    </td>
                    <td className="cell-value font-mono">{formatCurrency(venta.total)}</td>
                  </tr>
                ))}
                {ventas.length === 0 && (
                  <tr>
                    <td colSpan={5} data-label="">
                      <EmptyState message="No hay ventas registradas todavía." />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <ListFooter
            shown={ventas.length}
            total={historial.total}
            loading={historial.loadingMore}
            onLoadMore={historial.loadMore}
          />
        </>
      )}
    </div>
  );
}
