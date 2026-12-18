# Ficha de cliente ampliada

Disponible en los planes Basico e Integral. API en `/api/client-records`, pantalla en `/admin/clientes/:id`
(boton "Ver ficha" en el listado de Clientes).

## Que guarda

| Pestana | Datos | Quien accede |
|---|---|---|
| Datos | fecha de nacimiento, preferencias, etiquetas | Dev, Encargado, Barbero |
| Historial | visitas (cortes) con la nota del servicio | Dev, Encargado, Barbero |
| Notas y fotos | notas internas, fotos antes/despues | Dev, Encargado, Barbero |
| Estetica | antecedentes y consentimientos firmados | **Dev, Encargado y el profesional que atendio al cliente** |

"Atendio" = tiene al menos un corte, o un turno no cancelado, con ese cliente (`client-records.access.ts`).

La seccion Estetica se activa por negocio en **Datos del negocio** (viene desactivada). Al desactivarla se oculta
y la API responde 404, pero no se borra nada.

## Aislamiento

- Los datos nuevos viven en tablas propias (`client_profiles`, `client_photos`, `aesthetic_records`,
  `client_consents`), **no** como columnas de `Client`: `Client` se serializa entero en el listado de Clientes
  y en la respuesta de la reserva publica. Hay un test que lo vigila.
- Archivos: storage **privado** (`lib/storage/privateStorage.ts`). Local: `backend/private-uploads/`
  (fuera de `uploads/`, que se sirve como estatico). Supabase: bucket aparte
  `SUPABASE_PRIVATE_BUCKET` (default `client-files-private`), que tiene que crearse como **no publico**.
  No hay URL publica: se leen solo por `GET /api/client-records/{photos|consents}/:id/file` con sesion, y el
  permiso se evalua contra el cliente del archivo. Las rutas incluyen el `tenantId`, y las filas estan
  filtradas por negocio.
- Se valida el contenido (PDF por cabecera, imagenes decodificadas con sharp), no solo el mimetype.
- Al registrar un corte se puede agregar nota y foto (con cliente elegido); la foto queda en la ficha.

## Antes de desplegar

1. Aplicar la migracion `20261218160000_add_client_records`.
2. En Supabase, crear el bucket privado y definir `SUPABASE_PRIVATE_BUCKET` si no se usa el nombre por defecto.
