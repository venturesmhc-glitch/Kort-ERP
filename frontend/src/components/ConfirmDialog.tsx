import { useState } from 'react';
import { Dialog } from './Dialog';

interface ConfirmDialogProps {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  // Accion destructiva: el boton de confirmar va en rojo y siempre con texto.
  danger?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

// Confirmacion corta para acciones destructivas (No vino, Cancelar turno).
export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  cancelLabel = 'Volver',
  danger,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const [busy, setBusy] = useState(false);

  async function handleConfirm() {
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog variant="modal" width={420} label={title} onClose={onCancel}>
      <div className="confirm-dialog">
        <h2 className="confirm-dialog-title">{title}</h2>
        <p className="confirm-dialog-message">{message}</p>
        <div className="confirm-dialog-actions">
          <button type="button" className="button-secondary" data-autofocus onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={danger ? 'button-danger' : 'button-primary'}
            onClick={handleConfirm}
            disabled={busy}
          >
            {busy ? 'Guardando...' : confirmLabel}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
