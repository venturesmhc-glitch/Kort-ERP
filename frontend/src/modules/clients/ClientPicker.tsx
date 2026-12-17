import { useEffect, useRef, useState } from 'react';
import { searchClientsRequest } from './clients.api';
import type { Client } from './clients.types';

// Cliente elegido en la carga rapida: con id = ya existe, sin id = se da de
// alta (o se reutiliza por telefono) al guardar el turno/corte.
export interface ClientSelection {
  id?: string;
  firstName: string;
  lastName: string;
  phone: string;
}

export function isClientSelectionComplete(value: ClientSelection | null): value is ClientSelection {
  return !!value && !!value.firstName.trim() && !!value.lastName.trim() && value.phone.trim().length >= 6;
}

interface ClientPickerProps {
  value: ClientSelection | null;
  onChange: (value: ClientSelection | null) => void;
  autoFocus?: boolean;
}

export function ClientPicker({ value, onChange, autoFocus }: ClientPickerProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Client[]>([]);
  const [searching, setSearching] = useState(false);
  const [creating, setCreating] = useState(false);
  const requestId = useRef(0);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const current = ++requestId.current;
    const timer = setTimeout(() => {
      searchClientsRequest(q)
        .then((items) => {
          if (current === requestId.current) setResults(items);
        })
        .catch(() => {
          if (current === requestId.current) setResults([]);
        })
        .finally(() => {
          if (current === requestId.current) setSearching(false);
        });
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  function reset() {
    setQuery('');
    setResults([]);
    setCreating(false);
    onChange(null);
  }

  if (creating) {
    const current = value ?? { firstName: '', lastName: '', phone: '' };
    const patch = (field: keyof ClientSelection, text: string) => onChange({ ...current, [field]: text });
    return (
      <div className="client-picker-new">
        <div className="client-picker-new-row">
          <input
            placeholder="Nombre"
            value={current.firstName}
            autoFocus
            onChange={(e) => patch('firstName', e.target.value)}
          />
          <input
            placeholder="Apellido"
            value={current.lastName}
            onChange={(e) => patch('lastName', e.target.value)}
          />
        </div>
        <input
          placeholder="Telefono"
          inputMode="tel"
          value={current.phone}
          onChange={(e) => patch('phone', e.target.value)}
        />
        <button type="button" className="client-picker-link" onClick={reset}>
          Buscar un cliente existente
        </button>
      </div>
    );
  }

  if (value) {
    return (
      <div className="client-picker-chip">
        <div>
          <strong>
            {value.firstName} {value.lastName}
          </strong>
          <span className="text-muted"> · {value.phone}</span>
        </div>
        <button type="button" className="client-picker-link" onClick={reset}>
          Cambiar
        </button>
      </div>
    );
  }

  const trimmed = query.trim();
  return (
    <div className="client-picker">
      <input
        type="search"
        placeholder="Buscar cliente por nombre o telefono"
        value={query}
        autoFocus={autoFocus}
        onChange={(e) => setQuery(e.target.value)}
      />
      {trimmed.length >= 2 && (
        <div className="client-picker-results">
          {results.map((client) => (
            <button
              key={client.id}
              type="button"
              className="client-picker-option"
              onClick={() =>
                onChange({
                  id: client.id,
                  firstName: client.firstName,
                  lastName: client.lastName,
                  phone: client.phone,
                })
              }
            >
              <strong>
                {client.firstName} {client.lastName}
              </strong>
              <span className="text-muted">{client.phone}</span>
            </button>
          ))}
          {!searching && results.length === 0 && <div className="client-picker-empty">Sin resultados</div>}
          <button
            type="button"
            className="client-picker-option client-picker-create"
            onClick={() => {
              const digits = /^[\d\s+()-]+$/.test(trimmed);
              const [first = '', ...rest] = digits ? [] : trimmed.split(/\s+/);
              setCreating(true);
              onChange({
                firstName: first,
                lastName: rest.join(' '),
                phone: digits ? trimmed : '',
              });
            }}
          >
            + Cargar cliente nuevo
          </button>
        </div>
      )}
    </div>
  );
}
