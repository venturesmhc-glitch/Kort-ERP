# Alertas de stock avanzadas (Plan Integral)

Lo que promete la landing y la pantalla de Planes, y que ahora existe (solo Plan Integral, Dev/Encargado):

1. **Centro de alertas** en el encabezado del panel: icono con contador y lista de articulos en minimo o critico
   (criticos primero), cada uno con dias de stock restante y acceso a la orden de compra
   (ver la orden en borrador, o crearla si tiene proveedor; si no tiene, lleva a Proveedores).
   `GET /api/stock-alerts`, `POST /api/stock-alerts/:articleId/draft-order`.
2. **Email al Encargado** cuando un articulo cruza a critico, y un **resumen diario** con la hora configurable
   en la pantalla de Articulos (hora de Argentina). Se pueden apagar por separado.
3. **Dias de stock restante** por articulo = stock / (egresos de los ultimos 30 dias / 30), redondeado hacia
   abajo. Los egresos son los movimientos de stock de tipo salida (ventas y consumos). Sin egresos en 30 dias
   no hay estimacion ("Sin ventas en 30 dias"). Tambien es una columna en Articulos.

## Como funciona el aviso

- Al descontar stock (`StockService.applyMovement`), si el negocio es Integral y el articulo pasa de arriba del
  critico a critico o menos, se guarda un `StockAlertEvent` en la misma transaccion (si la venta se revierte, no
  hay aviso). Seguir en critico no vuelve a avisar.
- Un job (`stock-alerts.job.ts`, cada 5 min) envia los eventos pendientes por email (Resend) a los usuarios
  ENCARGADO activos, y el resumen diario cuando pasa la hora configurada. Un fallo de envio se reintenta; pasadas
  24 h el aviso se descarta. Al bajar de plan, los avisos pendientes se descartan.
- Sin `RESEND_API_KEY` el envio es un no-op con log (igual que el resto de los emails).

## Antes de desplegar

Aplicar la migracion `20261218170000_add_stock_alerts`. El job corre dentro del proceso del backend: con mas de
una instancia, cada una lo ejecutaria (hoy hay una sola en Render).
