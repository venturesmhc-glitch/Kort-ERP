import { useEffect, useState, type FormEvent } from 'react';
import {
  ventaItemFormSchema,
  clienteVentaFormSchema,
  type VentaItemFormValues,
  type ClienteVentaFormValues,
} from './ventas.schema';
import { listArticulosRequest } from '../articulos/articulos.api';
import type { Articulo } from '../articulos/articulos.types';
import { ClientPicker, type ClientSelection } from '../clients/ClientPicker';
import { formatCurrency } from '../../lib/format';
import type { CrearVentaInput, CrearVentaItemInput } from './ventas.api';
import { validateDiscountRequest, type ValidateDiscountResult } from '../discounts/discounts.api';
import { useToast } from '../../components/toast/ToastProvider';
import { getErrorMessage, getFieldError, type FieldIssue } from '../../lib/apiErrors';

interface CartLine extends CrearVentaItemInput {
  key: string;
  articuloNombre: string;
}

interface VentaFormProps {
  onSubmit: (values: CrearVentaInput) => Promise<void>;
  onCancel: () => void;
}

export function VentaForm({ onSubmit, onCancel }: VentaFormProps) {
  const toast = useToast();
  const [articulos, setArticulos] = useState<Articulo[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [itemValues, setItemValues] = useState<VentaItemFormValues>({
    articuloId: '',
    articuloNombre: '',
    cantidad: 1,
    precioUnitario: 0,
  });
  const [cliente, setCliente] = useState<ClientSelection | null>(null);
  const [itemIssues, setItemIssues] = useState<FieldIssue[] | undefined>(undefined);
  const [clienteIssues, setClienteIssues] = useState<FieldIssue[] | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [discountCode, setDiscountCode] = useState('');
  const [discountPreview, setDiscountPreview] = useState<ValidateDiscountResult | null>(null);
  const [checkingDiscount, setCheckingDiscount] = useState(false);

  useEffect(() => {
    listArticulosRequest().then((items) => {
      const disponibles = items.filter((item) => item.stock > 0);
      setArticulos(disponibles);
      const first = disponibles[0];
      if (first) {
        setItemValues((prev) => ({
          ...prev,
          articuloId: first.id,
          articuloNombre: first.nombre,
          precioUnitario: first.precio,
        }));
      }
    });
  }, []);

  const articuloSeleccionado = articulos.find((a) => a.id === itemValues.articuloId);
  const cantidadEnCarrito = cart
    .filter((line) => line.articuloId === itemValues.articuloId)
    .reduce((sum, line) => sum + line.cantidad, 0);
  const disponible = articuloSeleccionado ? articuloSeleccionado.stock - cantidadEnCarrito : 0;

  function handleAgregarItem() {
    setItemIssues(undefined);
    const parsed = ventaItemFormSchema.safeParse(itemValues);
    if (!parsed.success) {
      setItemIssues(parsed.error.issues);
      return;
    }
    if (parsed.data.cantidad > disponible) {
      setItemIssues([{ path: ['cantidad'], message: `Stock insuficiente (disponible: ${disponible})` }]);
      return;
    }
    setCart((prev) => [
      ...prev,
      {
        key: `${parsed.data.articuloId}-${Date.now()}`,
        articuloId: parsed.data.articuloId,
        articuloNombre: parsed.data.articuloNombre,
        cantidad: parsed.data.cantidad,
        precioUnitario: parsed.data.precioUnitario,
      },
    ]);
    setItemValues((prev) => ({ ...prev, cantidad: 1 }));
  }

  function handleQuitarItem(key: string) {
    setCart((prev) => prev.filter((line) => line.key !== key));
  }

  const total = cart.reduce((sum, line) => sum + line.cantidad * line.precioUnitario, 0);

  // El carrito o el cliente cambiaron desde la ultima vez que se probo el cupon:
  // el preview (calculado con los datos de ese momento) ya no es confiable.
  useEffect(() => {
    setDiscountPreview(null);
  }, [cart, cliente?.phone]);

  async function handleAplicarCupon() {
    if (!discountCode.trim() || cart.length === 0) return;
    setCheckingDiscount(true);
    setDiscountPreview(null);
    try {
      const result = await validateDiscountRequest({
        code: discountCode.trim(),
        items: cart.map((line) => ({ articleId: line.articuloId, quantity: line.cantidad })),
        clientPhone: cliente?.phone.trim() || undefined,
      });
      setDiscountPreview(result);
      if (!result.valid) {
        toast.error(result.reason ?? 'Cupón inválido');
      }
    } catch (err) {
      toast.error(getErrorMessage(err, 'No se pudo validar el cupón'));
    } finally {
      setCheckingDiscount(false);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setClienteIssues(undefined);

    if (cart.length === 0) {
      toast.error('Agregá al menos un artículo al carrito');
      return;
    }

    let clienteNuevoPayload: ClienteVentaFormValues | undefined;
    if (cliente && !cliente.id) {
      const parsedCliente = clienteVentaFormSchema.safeParse(cliente);
      if (!parsedCliente.success) {
        setClienteIssues(parsedCliente.error.issues);
        return;
      }
      clienteNuevoPayload = parsedCliente.data;
    }

    setSaving(true);
    try {
      await onSubmit({
        items: cart.map(({ articuloId, cantidad, precioUnitario }) => ({
          articuloId,
          cantidad,
          precioUnitario,
        })),
        clienteId: cliente?.id,
        clienteNuevo: clienteNuevoPayload,
        discountCode: discountCode.trim() || undefined,
      });
    } catch (err) {
      toast.error(getErrorMessage(err, 'No se pudo registrar la venta'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="client-form" onSubmit={handleSubmit}>
      <h3>Agregar artículo</h3>
      <label htmlFor="articulo">Artículo</label>
      <select
        id="articulo"
        value={itemValues.articuloId}
        onChange={(e) => {
          const articulo = articulos.find((a) => a.id === e.target.value);
          setItemValues((prev) => ({
            ...prev,
            articuloId: e.target.value,
            articuloNombre: articulo?.nombre ?? '',
            precioUnitario: articulo?.precio ?? 0,
          }));
        }}
      >
        {articulos.length === 0 && <option value="">Sin stock disponible</option>}
        {articulos.map((articulo) => (
          <option key={articulo.id} value={articulo.id}>
            {articulo.nombre} (stock: {articulo.stock})
          </option>
        ))}
      </select>
      {getFieldError(itemIssues, 'articuloId') && (
        <p className="form-error">{getFieldError(itemIssues, 'articuloId')}</p>
      )}

      <label htmlFor="cantidad">Cantidad</label>
      <input
        id="cantidad"
        type="number"
        min="1"
        step="1"
        value={itemValues.cantidad}
        onChange={(e) => setItemValues((prev) => ({ ...prev, cantidad: Number(e.target.value) }))}
      />
      {getFieldError(itemIssues, 'cantidad') && (
        <p className="form-error">{getFieldError(itemIssues, 'cantidad')}</p>
      )}

      <label htmlFor="precioUnitario">Precio unitario</label>
      <input
        id="precioUnitario"
        type="number"
        min="0"
        step="0.01"
        value={itemValues.precioUnitario}
        onChange={(e) => setItemValues((prev) => ({ ...prev, precioUnitario: Number(e.target.value) }))}
      />
      {getFieldError(itemIssues, 'precioUnitario') && (
        <p className="form-error">{getFieldError(itemIssues, 'precioUnitario')}</p>
      )}

      <button type="button" onClick={handleAgregarItem} disabled={articulos.length === 0}>
        Agregar al carrito
      </button>

      {cart.length > 0 && (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Artículo</th>
                <th>Cantidad</th>
                <th>Precio unit.</th>
                <th>Subtotal</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {cart.map((line) => (
                <tr key={line.key}>
                  <td>{line.articuloNombre}</td>
                  <td>{line.cantidad}</td>
                  <td>{formatCurrency(line.precioUnitario)}</td>
                  <td>{formatCurrency(line.cantidad * line.precioUnitario)}</td>
                  <td className="data-table-actions">
                    <button type="button" onClick={() => handleQuitarItem(line.key)}>
                      Quitar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <label htmlFor="discountCode">Cupón de descuento (opcional)</label>
      <div style={{ display: 'flex', gap: '0.5rem' }}>
        <input
          id="discountCode"
          value={discountCode}
          onChange={(e) => setDiscountCode(e.target.value)}
          placeholder="CÓDIGO"
        />
        <button
          type="button"
          onClick={handleAplicarCupon}
          disabled={checkingDiscount || !discountCode.trim() || cart.length === 0}
        >
          {checkingDiscount ? 'Verificando...' : 'Aplicar'}
        </button>
      </div>
      {discountPreview && (
        <p className={discountPreview.valid ? 'text-muted' : 'form-error'}>
          {discountPreview.valid && discountPreview.merch
            ? `Cupón válido: -${formatCurrency(discountPreview.merch.discountAmount)}`
            : (discountPreview.reason ?? 'Este cupón no aplica a este carrito')}
        </p>
      )}

      <p>
        Total del carrito:{' '}
        <strong>
          {formatCurrency(discountPreview?.valid && discountPreview.merch ? discountPreview.merch.total : total)}
        </strong>
      </p>

      <h3>Cliente (opcional)</h3>
      <ClientPicker value={cliente} onChange={setCliente} />
      {clienteIssues && <p className="form-error">{clienteIssues[0]?.message}</p>}

      <div className="client-form-actions">
        <button type="button" onClick={onCancel} disabled={saving}>
          Cancelar
        </button>
        <button type="submit" disabled={saving || cart.length === 0}>
          {saving ? 'Confirmando...' : 'Confirmar venta'}
        </button>
      </div>
    </form>
  );
}
