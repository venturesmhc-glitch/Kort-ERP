import { lazy } from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AdminLayout } from './layouts/AdminLayout';
import { PublicLayout } from './layouts/PublicLayout';
import { PublicTenantGate } from './layouts/PublicTenantGate';
import { ProtectedRoute } from './components/ProtectedRoute';
import { LoginPage } from './modules/auth/LoginPage';
import { LazyRoute as Lazy } from './components/LazyRoute';
import { TurnosRoute } from './modules/turnos/TurnosRoute';

// Code-splitting por ruta: cada pagina del panel admin (y el resto del sitio
// publico salvo LoginPage/PublicLayout, que son parte del shell inicial) se
// carga en su propio chunk. Antes router.tsx importaba las ~24 paginas de
// forma estatica y todo terminaba en un unico bundle sin dividir - esto pesa
// especialmente en el wizard publico de turnos en mobile/3G, encima del
// cold-start del backend (ver docs/auditoria-2026-08-19.md #2.5).
const DashboardPage = lazy(() => import('./modules/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const ClientsPage = lazy(() => import('./modules/clients/ClientsPage').then((m) => ({ default: m.ClientsPage })));
const UsersPage = lazy(() => import('./modules/users/UsersPage').then((m) => ({ default: m.UsersPage })));
const HorariosPage = lazy(() => import('./modules/turnos/HorariosPage').then((m) => ({ default: m.HorariosPage })));
const CortesPage = lazy(() => import('./modules/cortes/CortesPage').then((m) => ({ default: m.CortesPage })));
const ArticulosPage = lazy(() => import('./modules/articulos/ArticulosPage').then((m) => ({ default: m.ArticulosPage })));
const VentasPage = lazy(() => import('./modules/ventas/VentasPage').then((m) => ({ default: m.VentasPage })));
const TesoreriaPage = lazy(() => import('./modules/tesoreria/TesoreriaPage').then((m) => ({ default: m.TesoreriaPage })));
const EstadisticasPage = lazy(() =>
  import('./modules/estadisticas/EstadisticasPage').then((m) => ({ default: m.EstadisticasPage }))
);
const LandingHomePage = lazy(() =>
  import('./modules/landing/LandingHomePage').then((m) => ({ default: m.LandingHomePage }))
);
const ContactPage = lazy(() => import('./modules/landing/ContactPage').then((m) => ({ default: m.ContactPage })));
const TurnoWizardPage = lazy(() =>
  import('./modules/public-turnos/TurnoWizardPage').then((m) => ({ default: m.TurnoWizardPage }))
);
const StorePage = lazy(() => import('./modules/public-store/StorePage').then((m) => ({ default: m.StorePage })));
const SuppliersPage = lazy(() => import('./modules/suppliers/SuppliersPage').then((m) => ({ default: m.SuppliersPage })));
const PurchaseOrdersPage = lazy(() =>
  import('./modules/purchase-orders/PurchaseOrdersPage').then((m) => ({ default: m.PurchaseOrdersPage }))
);
const PurchaseOrderDetailPage = lazy(() =>
  import('./modules/purchase-orders/PurchaseOrderDetailPage').then((m) => ({ default: m.PurchaseOrderDetailPage }))
);
const ReportsPage = lazy(() => import('./modules/reports/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const PlanSettingsPage = lazy(() =>
  import('./modules/plan/PlanSettingsPage').then((m) => ({ default: m.PlanSettingsPage }))
);
const BusinessSettingsPage = lazy(() =>
  import('./modules/business-settings/BusinessSettingsPage').then((m) => ({ default: m.BusinessSettingsPage }))
);
const DiscountsPage = lazy(() => import('./modules/discounts/DiscountsPage').then((m) => ({ default: m.DiscountsPage })));
const GrowthSettingsPage = lazy(() =>
  import('./modules/growth/GrowthSettingsPage').then((m) => ({ default: m.GrowthSettingsPage }))
);
const WaitlistPage = lazy(() => import('./modules/waitlist/WaitlistPage').then((m) => ({ default: m.WaitlistPage })));
const WaitlistOfferPage = lazy(() =>
  import('./modules/waitlist/WaitlistOfferPage').then((m) => ({ default: m.WaitlistOfferPage }))
);
const ClientDetailPage = lazy(() =>
  import('./modules/client-records/ClientDetailPage').then((m) => ({ default: m.ClientDetailPage }))
);
const LiquidacionPage = lazy(() =>
  import('./modules/comisiones/LiquidacionPage').then((m) => ({ default: m.LiquidacionPage }))
);

export const router = createBrowserRouter([
  // Desde el pasaje a multi-tenant el sitio publico vive bajo /t/:slug, asi
  // que la raiz del dominio no tiene contenido propio: se manda al login del
  // panel (antes quedaba sin ruta y React Router mostraba "404 Not Found").
  {
    path: '/',
    element: <Navigate to="/admin/login" replace />,
  },
  {
    path: '/admin/login',
    element: <LoginPage />,
  },
  // Sitio publico de cada barberia, identificado por el slug del tenant en
  // la URL (ver PublicTenantGate / middleware/resolveTenantFromSlug.ts del
  // backend). El wizard vive fuera de PublicLayout: cada paso tiene su
  // propia cabecera (ver design_handoff_kort_ui) y no debe mostrar la
  // navegacion del sitio publico ni el link de login del equipo.
  {
    path: '/t/:slug/turnos',
    element: (
      <PublicTenantGate>
        <Lazy>
          <TurnoWizardPage />
        </Lazy>
      </PublicTenantGate>
    ),
  },
  // Link del aviso de lista de espera: pagina propia (sin PublicLayout), igual que el wizard.
  {
    path: '/t/:slug/espera/:token',
    element: (
      <PublicTenantGate>
        <Lazy>
          <WaitlistOfferPage />
        </Lazy>
      </PublicTenantGate>
    ),
  },
  {
    path: '/t/:slug',
    element: (
      <PublicTenantGate>
        <PublicLayout />
      </PublicTenantGate>
    ),
    children: [
      {
        index: true,
        element: (
          <Lazy>
            <LandingHomePage />
          </Lazy>
        ),
      },
      {
        path: 'tienda',
        element: (
          <Lazy>
            <StorePage />
          </Lazy>
        ),
      },
      {
        path: 'contacto',
        element: (
          <Lazy>
            <ContactPage />
          </Lazy>
        ),
      },
    ],
  },
  {
    path: '/admin',
    element: <ProtectedRoute />,
    children: [
      {
        element: <AdminLayout />,
        children: [
          {
            index: true,
            element: (
              <Lazy>
                <DashboardPage />
              </Lazy>
            ),
          },
          {
            path: 'clientes',
            element: (
              <Lazy>
                <ClientsPage />
              </Lazy>
            ),
          },
          {
            path: 'clientes/:id',
            element: (
              <Lazy>
                <ClientDetailPage />
              </Lazy>
            ),
          },
          {
            path: 'turnos',
            element: <TurnosRoute />,
          },
          {
            path: 'equipo/horarios',
            element: (
              <Lazy>
                <HorariosPage />
              </Lazy>
            ),
          },
          { path: 'horarios', element: <Navigate to="/admin/equipo/horarios" replace /> },
          // Liquidacion: todos los roles (el Barbero ve solo la suya, lo fuerza el backend).
          {
            path: 'liquidacion',
            element: (
              <Lazy>
                <LiquidacionPage />
              </Lazy>
            ),
          },
          {
            path: 'cortes',
            element: (
              <Lazy>
                <CortesPage />
              </Lazy>
            ),
          },
          // Reportes: el Barbero entra, pero solo ve el listado de stock.
          {
            path: 'reportes',
            element: (
              <Lazy>
                <ReportsPage />
              </Lazy>
            ),
          },
          {
            element: <ProtectedRoute allowedRoles={['DEV', 'ENCARGADO']} />,
            children: [
              {
                path: 'articulos',
                element: (
                  <Lazy>
                    <ArticulosPage />
                  </Lazy>
                ),
              },
              // Plan Integral: ademas del rol, cada pagina valida el plan (ver PlanGate).
              {
                path: 'proveedores',
                element: (
                  <Lazy>
                    <SuppliersPage />
                  </Lazy>
                ),
              },
              {
                path: 'ordenes-compra',
                element: (
                  <Lazy>
                    <PurchaseOrdersPage />
                  </Lazy>
                ),
              },
              {
                path: 'ordenes-compra/:id',
                element: (
                  <Lazy>
                    <PurchaseOrderDetailPage />
                  </Lazy>
                ),
              },
              {
                path: 'ventas',
                element: (
                  <Lazy>
                    <VentasPage />
                  </Lazy>
                ),
              },
              {
                path: 'descuentos',
                element: (
                  <Lazy>
                    <DiscountsPage />
                  </Lazy>
                ),
              },
              {
                path: 'lista-espera',
                element: (
                  <Lazy>
                    <WaitlistPage />
                  </Lazy>
                ),
              },
              {
                path: 'tesoreria',
                element: (
                  <Lazy>
                    <TesoreriaPage />
                  </Lazy>
                ),
              },
              {
                path: 'usuarios',
                element: (
                  <Lazy>
                    <UsersPage />
                  </Lazy>
                ),
              },
              {
                path: 'estadisticas',
                element: (
                  <Lazy>
                    <EstadisticasPage />
                  </Lazy>
                ),
              },
              {
                path: 'negocio',
                element: (
                  <Lazy>
                    <BusinessSettingsPage />
                  </Lazy>
                ),
              },
              {
                path: 'fidelizacion',
                element: (
                  <Lazy>
                    <GrowthSettingsPage />
                  </Lazy>
                ),
              },
            ],
          },
          {
            element: <ProtectedRoute allowedRoles={['DEV']} />,
            children: [
              {
                path: 'plan',
                element: (
                  <Lazy>
                    <PlanSettingsPage />
                  </Lazy>
                ),
              },
            ],
          },
        ],
      },
    ],
  },
  // Cualquier otra URL (typos, slugs mal escritos sin /t/) vuelve a la raiz
  // en vez de mostrar el error crudo de React Router.
  {
    path: '*',
    element: <Navigate to="/" replace />,
  },
]);
