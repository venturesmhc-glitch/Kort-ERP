import { useEffect, useLayoutEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { OfflineBanner } from '../components/OfflineBanner';
import { Dialog } from '../components/Dialog';
import { useAuth } from '../modules/auth/AuthContext';
import { useTheme } from '../theme/ThemeProvider';
import { useBusinessSettings } from '../modules/business-settings/BusinessSettingsContext';
import { useNotifications } from '../modules/notifications/useNotifications';
import { NotificationBell } from '../components/NotificationBell';
import { StockAlertsBell } from '../modules/stock-alerts/StockAlertsBell';
import { IconClose, IconLock, IconLogout, IconExternal, IconMore } from '../components/icons/NavIcons';
import { usePlan } from '../modules/plan/PlanContext';
import { fixedItemsFor, moreGroupsFor, pageTitleFor } from './nav.config';
import { useBusinessTheme } from '../config/useBusinessTheme';

const DATE_LABEL = new Intl.DateTimeFormat('es-AR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
}).format(new Date());

const MOBILE_DATE_LABEL = new Intl.DateTimeFormat('es-AR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
}).format(new Date());

function initialsOf(firstName?: string, lastName?: string) {
  return `${firstName?.[0] ?? ''}${lastName?.[0] ?? ''}`.toUpperCase() || '?';
}

export function AdminLayout() {
  const { user, logout } = useAuth();
  // "Ver sitio publico": el sitio de cada barberia vive bajo /t/:slug (ver
  // router.tsx), a diferencia del panel admin que no lleva slug en la URL.
  const publicSiteUrl = user ? `/t/${user.tenantSlug}` : '/';
  const { theme, toggleTheme } = useTheme();
  const { settings } = useBusinessSettings();
  const location = useLocation();
  const navigate = useNavigate();
  useBusinessTheme();
  const { isIntegral } = usePlan();
  // Rediseno (styles/ui-v2.css): formas y tamanos de todo el panel menos la
  // agenda "Lista viva". Colores y tipografia son los mismos en los dos. Va en <html> para que alcance tambien a los dialogos
  // (portales).
  const isAgenda = location.pathname.startsWith('/admin/turnos');
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('ui-v2', !isAgenda);
    return () => root.classList.remove('ui-v2');
  }, [isAgenda]);
  const { notifications, unreadCount, markAllRead } = useNotifications(user?.id);
  // Deriva el contador del mismo feed de notificaciones en vez de pedir
  // listStockBajoRequest aparte: se actualiza con el mismo polling que la campanita.
  const stockBajoCount = notifications.filter((n) => n.tipo === 'stock_bajo').length;
  const [accountOpen, setAccountOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [fabOpen, setFabOpen] = useState(false);
  const [logoBroken, setLogoBroken] = useState(false);

  useEffect(() => setLogoBroken(false), [settings.logoUrl]);

  useEffect(() => {
    setMoreOpen(false);
    setAccountOpen(false);
    setFabOpen(false);
  }, [location.pathname]);

  // Atajos de teclado (escritorio): N = nuevo turno, C = corte rapido.
  // No se activan escribiendo en un campo ni con un dialogo abierto. Los
  // dialogos nuevos (<Dialog>) cierran solos con Esc; este handler solo
  // cubre las hojas viejas que todavia no se migraron.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === 'Escape') {
        document.querySelector<HTMLElement>('.sheet-overlay:not(.dialog-overlay)')?.click();
        return;
      }
      const target = event.target as HTMLElement | null;
      const typing =
        !!target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable);
      if (typing || document.querySelector('[role="dialog"]')) return;
      const key = event.key.toLowerCase();
      if (key === 'n') {
        event.preventDefault();
        navigate('/admin/turnos?nuevo=1');
      } else if (key === 'c') {
        event.preventDefault();
        navigate('/admin/cortes?nuevo=1');
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate]);

  const role = user?.role;
  const fixedItems = role ? fixedItemsFor(role) : [];
  const moreGroups = role ? moreGroupsFor(role) : [];
  const moreIsActive = moreGroups.some((group) =>
    group.items.some((item) => (item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)))
  );

  const logo =
    settings.logoUrl && !logoBroken ? (
      <img src={settings.logoUrl} alt="" className="rail-logo-image" onError={() => setLogoBroken(true)} />
    ) : (
      <span className="rail-logo-mark">K</span>
    );

  const accountActions = (
    <>
      <NavLink to={publicSiteUrl} className="account-popover-item">
        <IconExternal /> Ver sitio publico
      </NavLink>
      <button type="button" className="account-popover-item" onClick={toggleTheme}>
        {theme === 'light' ? 'Modo oscuro' : 'Modo claro'}
      </button>
      <button type="button" className="account-popover-item" onClick={logout}>
        <IconLogout /> Cerrar sesion
      </button>
    </>
  );

  return (
    <div className="admin-layout">
      <OfflineBanner />
      <nav className="admin-rail" aria-label="Navegación principal">
        <NavLink to="/admin" end className="rail-logo" aria-label="Ir al inicio" data-tip="Inicio">
          {logo}
        </NavLink>

        <div className="rail-items">
          {fixedItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => `rail-item${isActive ? ' active' : ''}`}
                aria-label={item.label}
                data-tip={item.label}
              >
                <Icon width={21} height={21} />
              </NavLink>
            );
          })}
          <button
            type="button"
            className={`rail-item${moreIsActive ? ' active' : ''}`}
            aria-label="Más secciones"
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            data-tip="Más secciones"
            onClick={() => setMoreOpen(true)}
          >
            <IconMore width={21} height={21} />
            {stockBajoCount > 0 && <span className="rail-dot" aria-hidden="true" />}
          </button>
        </div>

        <button
          type="button"
          className="rail-avatar"
          aria-label={`Cuenta de ${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim()}
          aria-haspopup="dialog"
          aria-expanded={accountOpen}
          data-tip="Cuenta"
          onClick={() => setAccountOpen(true)}
        >
          {initialsOf(user?.firstName, user?.lastName)}
        </button>
      </nav>

      <div className="admin-content">
        <header className="mobile-header">
          <NavLink to="/admin" end className="mobile-header-brand" aria-label="Ir al inicio">
            {settings.logoUrl && !logoBroken ? (
              <img
                src={settings.logoUrl}
                alt=""
                className="mobile-header-logo-image"
                onError={() => setLogoBroken(true)}
              />
            ) : (
              <span className="mobile-header-logo-mark">K</span>
            )}
          </NavLink>
          <div className="mobile-header-titles">
            <h1 className="mobile-header-title">{pageTitleFor(location.pathname)}</h1>
            <p className="mobile-header-subtitle">{MOBILE_DATE_LABEL}</p>
          </div>
          <div className="mobile-header-actions">
            <StockAlertsBell />
            <NotificationBell notifications={notifications} unreadCount={unreadCount} onOpen={markAllRead} />
            <button
              type="button"
              className="mobile-header-account"
              onClick={() => setMoreOpen(true)}
              aria-label="Cuenta y más opciones"
              aria-haspopup="dialog"
            >
              {initialsOf(user?.firstName, user?.lastName)}
            </button>
          </div>
        </header>

        {
          // La Agenda arma su propio encabezado (turnos de hoy, % de
          // ocupacion, accesos rapidos) que reemplaza a este generico.
          !location.pathname.startsWith('/admin/turnos') && (
            <header className="admin-header">
              <div className="admin-header-titles">
                <span className="admin-header-eyebrow">{DATE_LABEL}</span>
                <h1 className="admin-header-title">{pageTitleFor(location.pathname)}</h1>
              </div>
              <div className="admin-header-actions">
                <StockAlertsBell />
                <NotificationBell notifications={notifications} unreadCount={unreadCount} onOpen={markAllRead} />
              </div>
            </header>
          )
        }

        <main className="admin-main">
          <Outlet />
        </main>

        <nav className="mobile-tabbar" aria-label="Navegación principal">
          <div className="mobile-tabbar-pill">
            {fixedItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => `mobile-tab${isActive ? ' active' : ''}`}
              >
                {item.to === '/admin' ? 'Hoy' : item.label}
              </NavLink>
            ))}
          </div>
          <button type="button" className="mobile-fab" onClick={() => setFabOpen(true)} aria-label="Acciones rápidas" aria-haspopup="dialog">
            +
          </button>
        </nav>
      </div>

      {fabOpen && (
        <Dialog variant="sheet" label="Acciones rápidas" onClose={() => setFabOpen(false)}>
          <div className="sheet-handle" />
          <div className="sheet-header">
            <span className="sidebar-account-name">Acciones rápidas</span>
            <button type="button" className="sheet-close" onClick={() => setFabOpen(false)} aria-label="Cerrar">
              <IconClose />
            </button>
          </div>
          <div className="sheet-actions">
            {/* Cada accion abre directo el formulario (?nuevo=1), no el listado. */}
            <NavLink to="/admin/turnos?nuevo=1" className="sheet-action-pill" onClick={() => setFabOpen(false)}>
              Nuevo turno
            </NavLink>
            <NavLink to="/admin/cortes?nuevo=1" className="sheet-action-pill" onClick={() => setFabOpen(false)}>
              Cliente sin turno
            </NavLink>
            {role !== 'BARBERO' && (
              <NavLink to="/admin/ventas" className="sheet-action-pill" onClick={() => setFabOpen(false)}>
                Venta
              </NavLink>
            )}
          </div>
        </Dialog>
      )}

      {moreOpen && (
        <Dialog variant="flyout" className="dialog--more" label="Más secciones" onClose={() => setMoreOpen(false)}>
          <div className="sheet-handle" />
          <div className="sheet-header">
            <span className="sidebar-account-name">
              {user?.firstName} {user?.lastName} · {user?.role}
            </span>
            <button type="button" className="sheet-close" onClick={() => setMoreOpen(false)} aria-label="Cerrar">
              <IconClose />
            </button>
          </div>
          <div className="more-groups">
            {moreGroups.map((group) => (
              <section key={group.id} className="more-group" aria-label={group.title}>
                <h2 className="more-group-title">{group.title}</h2>
                <div className="sheet-nav">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const showBadge = item.badgeKey === 'stockBajo' && stockBajoCount > 0;
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.end}
                        className={({ isActive }) => `sheet-nav-item${isActive ? ' active' : ''}`}
                      >
                        <Icon />
                        <span>{item.label}</span>
                        {item.integralOnly && !isIntegral && (
                          <IconLock width={14} height={14} role="img" aria-label="Incluido en el Plan Integral" />
                        )}
                        {showBadge && (
                          <span className="sidebar-badge" aria-label={`${stockBajoCount} con stock bajo`}>
                            {stockBajoCount}
                          </span>
                        )}
                      </NavLink>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
          <div className="sheet-footer more-account-footer">{accountActions}</div>
        </Dialog>
      )}

      {accountOpen && (
        <Dialog variant="flyout" className="dialog--account" label="Cuenta" onClose={() => setAccountOpen(false)}>
          <div className="account-flyout-head">
            <span className="sidebar-account-name">
              {user?.firstName} {user?.lastName}
            </span>
            <span className="sidebar-account-role">{user?.role}</span>
          </div>
          <div className="sheet-footer account-flyout-actions">{accountActions}</div>
        </Dialog>
      )}
    </div>
  );
}
