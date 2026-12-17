import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { listBarberosRequest } from '../users/users.api';
import type { AppUser } from '../users/users.types';
import { listActiveCatalogItemsRequest } from '../catalogs/catalogs.api';
import type { CatalogItem } from '../catalogs/catalogs.types';
import { listCortesRequest } from '../cortes/cortes.api';
import { useAuth } from '../auth/AuthContext';
import { useBusinessSettings } from '../business-settings/BusinessSettingsContext';
import { EmptyState } from '../../components/AsyncState';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { barberoColorMap } from '../../lib/barberoColors';
import { formatCurrency, shiftIso } from '../../lib/format';
import type { Horario, Turno, TurnoEstado } from './turnos.types';
import type { CobroExtra } from './turnos.api';
import { minutesToTime } from './agenda.utils';
import { buildAgenda, ocupacionDia, type BarberoFiltro } from './agenda.groups';
import { Acordeon, FilaAtrasado, FilaEnSilla, FilaHueco, FilaTurno, TituloSeccion, type FilaCtx } from './AgendaRows';
import { AgendaSemana } from './AgendaSemana';
import { inicioSemana } from './agenda.week';
import { BarberoSwitch } from './BarberoSwitch';
import { CobrarDialog } from './CobrarDialog';
import { ConfirmarVariosDialog } from './ConfirmarVariosDialog';
import { NuevoTurnoDrawer } from './NuevoTurnoDrawer';
import { TurnoDetalle } from './TurnoDetalle';
import { useNow } from './useNow';

interface AgendaDiaProps {
  turnos: Turno[];
  horarios: Horario[];
  slotMinutos: number;
  onEstadoChange: (id: string, estado: TurnoEstado, cobro?: CobroExtra) => Promise<boolean>;
  onDelete: (id: string) => Promise<boolean>;
  onCreated: (turno: Turno) => void;
  // Un turno cambio de dia/hora o de barbero (reprogramar / cambiar barbero).
  onActualizado: (turno: Turno) => void;
  // Avisa que fecha se esta mirando, para cargar a demanda el mes si falta.
  onVisibleDateChange?: (fecha: string) => void;
  // Abre el link de reserva para compartir (solo Encargado/Dev).
  onCompartir?: () => void;
}

const FECHA_FORMAT = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });

function fechaDeIso(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function plural(n: number, uno: string, varios: string) {
  return `${n} ${n === 1 ? uno : varios}`;
}

// Agenda "Lista viva": un solo listado cronologico del dia con todos los
// barberos mezclados, ordenado por lo que hay que hacer ahora (ver
// agenda.groups.ts para las reglas de agrupamiento).
export function AgendaDia({
  turnos,
  horarios,
  slotMinutos,
  onEstadoChange,
  onDelete,
  onCreated,
  onActualizado,
  onVisibleDateChange,
  onCompartir,
}: AgendaDiaProps) {
  const { user } = useAuth();
  const { settings } = useBusinessSettings();
  const lockedBarberoId = user?.role === 'BARBERO' ? user.id : undefined;
  const { ahoraMin, hoy } = useNow();

  const [barberos, setBarberos] = useState<AppUser[]>([]);
  const [tiposCorte, setTiposCorte] = useState<CatalogItem[]>([]);
  const [fecha, setFecha] = useState(hoy);
  // El Barbero abre la agenda ya filtrada a sus propios turnos.
  const [filtro, setFiltro] = useState<BarberoFiltro>(lockedBarberoId ?? 'todos');
  const [cobradosAbierto, setCobradosAbierto] = useState(false);
  const [masTardeAbierto, setMasTardeAbierto] = useState(false);
  const [ocupadoId, setOcupadoId] = useState<string | null>(null);
  const [turnoAbierto, setTurnoAbierto] = useState<Turno | null>(null);
  const [noVino, setNoVino] = useState<Turno | null>(null);
  const [cobro, setCobro] = useState<Turno | null>(null);
  const [variosModo, setVariosModo] = useState<'confirmar' | 'avisar' | null>(null);
  const [quick, setQuick] = useState<{ barberoId?: string; fecha: string; hora?: string } | null>(null);
  const [precioCobrado, setPrecioCobrado] = useState<Map<string, number>>(new Map());

  useEffect(() => {
    listBarberosRequest()
      .then(setBarberos)
      .catch(() => undefined);
    listActiveCatalogItemsRequest('tipos-corte')
      .then(setTiposCorte)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    onVisibleDateChange?.(fecha);
    // Una semana puede cruzar de mes: se asegura tambien el otro extremo.
    const lunes = inicioSemana(fecha);
    onVisibleDateChange?.(lunes);
    onVisibleDateChange?.(shiftIso(lunes, 6));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fecha]);

  const barberoIds = useMemo(() => barberos.map((b) => b.id), [barberos]);
  const colores = useMemo(() => barberoColorMap(barberoIds), [barberoIds]);
  const barberoPorId = useMemo(() => new Map(barberos.map((b) => [b.id, b])), [barberos]);
  const precios = useMemo(() => new Map(tiposCorte.map((t) => [t.id, t.precio])), [tiposCorte]);
  const precioDe = (turno: Turno) => precios.get(turno.tipoCorteId);

  const grupos = useMemo(
    () => buildAgenda({ turnos, horarios, barberoIds, slotMinutos, fecha, hoy, ahoraMin, filtro }),
    [turnos, horarios, barberoIds, slotMinutos, fecha, hoy, ahoraMin, filtro]
  );

  const semana = useMemo(() => {
    const lunes = inicioSemana(fecha);
    return Array.from({ length: 7 }, (_, i) =>
      ocupacionDia(shiftIso(lunes, i), turnos, horarios, barberoIds, slotMinutos, filtro)
    );
  }, [fecha, turnos, horarios, barberoIds, slotMinutos, filtro]);

  // Total cobrado del dia: el precio real de cada corte generado (puede diferir
  // del de lista por descuentos); si todavia no llego, el de lista.
  const cobradosKey = grupos.cobrados.map((t) => t.id).join(',');
  useEffect(() => {
    if (!cobradosKey) return;
    let cancelado = false;
    listCortesRequest({ desde: shiftIso(fecha, -1), hasta: shiftIso(fecha, 1) })
      .then((cortes) => {
        if (cancelado) return;
        const mapa = new Map<string, number>();
        cortes.forEach((c) => c.appointmentId && mapa.set(c.appointmentId, c.precio));
        setPrecioCobrado(mapa);
      })
      .catch(() => undefined);
    return () => {
      cancelado = true;
    };
  }, [fecha, cobradosKey]);

  const totalCobrado = grupos.cobrados.reduce((sum, t) => sum + (precioCobrado.get(t.id) ?? precioDe(t) ?? 0), 0);

  // Acceso directo "Nuevo turno" desde el Inicio / boton (+): /admin/turnos?nuevo=1
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    if (searchParams.get('nuevo') !== '1') return;
    if (barberos.length === 0 || tiposCorte.length === 0) return;
    abrirNuevo();
    setSearchParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, barberos, tiposCorte]);

  // Desde un hueco llega con la hora (y el barbero si es uno solo); desde el
  // boton, con el barbero filtrado si lo hay.
  function abrirNuevo(hora?: string, barberoId?: string) {
    const barbero = barberoId ?? lockedBarberoId ?? (hora ? undefined : filtro !== 'todos' ? filtro : undefined);
    setQuick({ barberoId: barbero, fecha: fecha < hoy ? hoy : fecha, hora });
  }

  async function conOcupado(id: string, accion: () => Promise<unknown>) {
    if (ocupadoId) return;
    setOcupadoId(id);
    try {
      await accion();
    } finally {
      setOcupadoId(null);
    }
  }

  const confirmar = (turno: Turno) => conOcupado(turno.id, () => onEstadoChange(turno.id, 'confirmado'));

  async function confirmarVarios(ids: string[]) {
    await Promise.all(ids.map((id) => onEstadoChange(id, 'confirmado')));
  }

  const ctx: FilaCtx = { colores, barberos: barberoPorId, precioDe, ocupadoId };

  const fechaObj = fechaDeIso(fecha);
  const eyebrow =
    FECHA_FORMAT.format(fechaObj).toUpperCase() + (grupos.esHoy ? ` · ${minutesToTime(ahoraMin)}` : '');
  const sinConfirmarN = grupos.sinConfirmar.length;
  const hayAlgo =
    grupos.cobrados.length +
      grupos.atrasados.length +
      grupos.enSilla.length +
      grupos.proximos.length +
      (grupos.masTarde?.filas.length ?? 0) >
    0;

  function renderFila(fila: (typeof grupos.proximos)[number]) {
    return fila.kind === 'hueco' ? (
      <FilaHueco key={fila.key} fila={fila} ctx={ctx} slotMinutos={slotMinutos} onCargar={(b, h) => abrirNuevo(h, b)} />
    ) : (
      <FilaTurno key={fila.key} turno={fila.turno} ctx={ctx} onAbrir={setTurnoAbierto} onConfirmar={confirmar} />
    );
  }

  return (
    <div className="agd-page">
      <header className="agd-header">
        <div className="agd-header-titles">
          <span className="agd-eyebrow agd-eyebrow--lg">{eyebrow}</span>
          <h1 className="agd-title">Agenda</h1>
        </div>
        {!lockedBarberoId && barberos.length > 1 && (
          <BarberoSwitch barberos={barberos} colores={colores} value={filtro} onChange={setFiltro} />
        )}
        <button type="button" className="agd-new-btn" title="Nuevo turno (N)" onClick={() => abrirNuevo()}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
          Nuevo turno
        </button>
      </header>

      <div className="agd-body">
        <aside className="agd-side">
          <AgendaSemana
            fecha={fecha}
            hoy={hoy}
            ocupacion={semana}
            onSelect={setFecha}
            onCambiarSemana={(delta) => setFecha((f) => shiftIso(f, delta * 7))}
          />
          {!grupos.cerrado && !grupos.esPasado && (
            <div className="agd-side-card">
              <span>
                {grupos.esHoy ? 'Hoy' : 'Ese día'} {grupos.huecosRestantes === 1 ? 'queda' : 'quedan'}{' '}
                <strong>{plural(grupos.huecosRestantes, 'hueco', 'huecos')}</strong> sin reservar.
              </span>
              {onCompartir && (
                <button type="button" className="agd-link" onClick={onCompartir}>
                  Compartir link de reserva
                </button>
              )}
            </div>
          )}
        </aside>

        <section className="agd-list" aria-label={`Turnos del ${fechaObj.getDate()}`}>
          {sinConfirmarN > 0 && (
            <div className="agd-banner" role="status">
              <span className="agd-banner-text">
                <strong>{plural(sinConfirmarN, 'turno sin confirmar', 'turnos sin confirmar')}</strong>{' '}
                {grupos.esHoy ? 'para hoy' : 'para este día'}
              </span>
              <button type="button" className="agd-btn agd-btn--ghost agd-banner-avisar" onClick={() => setVariosModo('avisar')}>
                Avisar por WhatsApp
              </button>
              <button
                type="button"
                className="agd-btn agd-btn--solid"
                onClick={() => (sinConfirmarN === 1 ? confirmar(grupos.sinConfirmar[0]) : setVariosModo('confirmar'))}
              >
                {sinConfirmarN === 1 ? 'Confirmar' : `Confirmar los ${sinConfirmarN}`}
              </button>
            </div>
          )}

          {grupos.cobrados.length > 0 && (
            <Acordeon
              id="agd-cobrados"
              titulo={`Ya cobrados · ${plural(grupos.cobrados.length, 'turno', 'turnos')}`}
              derecha={totalCobrado > 0 ? formatCurrency(totalCobrado) : undefined}
              abierto={cobradosAbierto}
              onToggle={() => setCobradosAbierto((v) => !v)}
            >
              {grupos.cobrados.map((turno) => (
                <FilaTurnoCobrado key={turno.id} turno={turno} precio={precioCobrado.get(turno.id) ?? precioDe(turno)} onAbrir={setTurnoAbierto} />
              ))}
            </Acordeon>
          )}

          {grupos.atrasados.length > 0 && (
            <>
              <TituloSeccion>{grupos.esPasado ? 'SIN COBRAR' : 'PASARON DE HORA'}</TituloSeccion>
              {grupos.atrasados.map((turno) => (
                <FilaAtrasado
                  key={turno.id}
                  turno={turno}
                  ctx={ctx}
                  onAbrir={setTurnoAbierto}
                  onCobrar={setCobro}
                  onNoVino={setNoVino}
                />
              ))}
            </>
          )}

          {grupos.esHoy && (
            <>
              <TituloSeccion ahora={minutesToTime(ahoraMin)}>EN SILLA AHORA</TituloSeccion>
              {grupos.enSilla.length === 0 ? (
                <EmptyState message="Nadie en la silla en este momento." />
              ) : (
                grupos.enSilla.map((item) => (
                  <FilaEnSilla key={item.turno.id} item={item} ctx={ctx} onAbrir={setTurnoAbierto} onCobrar={setCobro} />
                ))
              )}
            </>
          )}

          {grupos.cerrado ? (
            <div className="agd-closed">
              <span className="agd-time">—</span>
              <span className="agd-name">Cerrado</span>
              <span className="agd-sub">
                {filtro === 'todos' ? 'Ningún barbero atiende este día.' : 'Este barbero no atiende este día.'}
              </span>
            </div>
          ) : (
            <>
              {!grupos.esPasado && (
                <TituloSeccion>{grupos.esHoy ? 'PRÓXIMOS' : 'TURNOS DEL DÍA'}</TituloSeccion>
              )}
              {grupos.proximos.map(renderFila)}
              {grupos.masTarde && (
                <Acordeon
                  id="agd-mas-tarde"
                  titulo={`Más tarde · ${grupos.masTarde.desde} a ${grupos.masTarde.hasta} · ${plural(grupos.masTarde.turnos, 'turno', 'turnos')} y ${plural(grupos.masTarde.huecos, 'hueco', 'huecos')}`}
                  abierto={masTardeAbierto}
                  onToggle={() => setMasTardeAbierto((v) => !v)}
                >
                  {grupos.masTarde.filas.map(renderFila)}
                </Acordeon>
              )}
            </>
          )}

          {!hayAlgo && !grupos.cerrado && (
            <EmptyState
              message={
                grupos.esPasado
                  ? 'No hubo turnos ese día.'
                  : 'No hay turnos para este día. Tocá "Nuevo turno" para cargar el primero.'
              }
            />
          )}
          {grupos.cerrado && !hayAlgo && <EmptyState message="No hay turnos cargados para este día." />}
        </section>
      </div>

      {turnoAbierto && (
        <TurnoDetalle
          turno={turnos.find((t) => t.id === turnoAbierto.id) ?? turnoAbierto}
          barberos={barberos}
          horarios={horarios}
          turnos={turnos}
          slotMinutos={slotMinutos}
          tiposCorte={tiposCorte}
          hoy={hoy}
          ahoraMin={ahoraMin}
          puedeCambiarBarbero={!lockedBarberoId}
          onClose={() => setTurnoAbierto(null)}
          onConfirmar={async (turno) => {
            if (await onEstadoChange(turno.id, 'confirmado')) setTurnoAbierto(null);
          }}
          onCobrar={(turno) => {
            setTurnoAbierto(null);
            setCobro(turno);
          }}
          onEliminar={async (turno) => {
            if (await onDelete(turno.id)) setTurnoAbierto(null);
          }}
          onActualizado={onActualizado}
        />
      )}

      {cobro && (
        <CobrarDialog
          turno={cobro}
          tiposCorte={tiposCorte}
          onClose={() => setCobro(null)}
          onCobrar={async (turno, datos) => {
            if (await onEstadoChange(turno.id, 'completado', datos)) setCobro(null);
          }}
        />
      )}

      {variosModo && (
        <ConfirmarVariosDialog
          turnos={grupos.sinConfirmar}
          negocio={settings.name}
          hoy={hoy}
          modo={variosModo}
          onConfirmar={confirmarVarios}
          onClose={() => setVariosModo(null)}
        />
      )}

      {noVino && (
        <ConfirmDialog
          danger
          title="¿Marcar que no vino?"
          message={`Se elimina el turno de ${noVino.clienteNombre} ${noVino.clienteApellido} de las ${noVino.hora} y se libera el horario.`}
          confirmLabel="Sí, no vino"
          onCancel={() => setNoVino(null)}
          onConfirm={async () => {
            await onDelete(noVino.id);
            setNoVino(null);
          }}
        />
      )}

      {quick && (
        <NuevoTurnoDrawer
          barberos={barberos}
          horarios={horarios}
          turnos={turnos}
          slotMinutos={slotMinutos}
          tiposCorte={tiposCorte}
          hoy={hoy}
          ahoraMin={ahoraMin}
          lockedBarberoId={lockedBarberoId}
          initial={quick}
          onClose={() => setQuick(null)}
          onCreated={onCreated}
        />
      )}
    </div>
  );
}

// Fila de un turno ya cobrado (solo dentro del acordeon "Ya cobrados").
function FilaTurnoCobrado({ turno, precio, onAbrir }: { turno: Turno; precio?: number; onAbrir: (t: Turno) => void }) {
  return (
    <div className="agd-row agd-row--cobrado">
      <button type="button" className="agd-row-main" onClick={() => onAbrir(turno)}>
        <span className="agd-time">{turno.hora}</span>
        <span className="agd-avatar agd-avatar--hueco" aria-hidden="true">
          ✓
        </span>
        <span className="agd-who">
          <span className="agd-name">
            {turno.clienteNombre} {turno.clienteApellido}
          </span>
          <span className="agd-sub">{turno.tipoCorteNombre}</span>
        </span>
        <span className="agd-chip">Cobrado</span>
      </button>
      <span className="agd-mono agd-price">{precio ? formatCurrency(precio) : ''}</span>
    </div>
  );
}
