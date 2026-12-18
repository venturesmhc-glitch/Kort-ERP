import { useEffect } from 'react';
import { accentVariables } from '../lib/accent';
import { useBusinessSettings } from '../modules/business-settings/BusinessSettingsContext';

// Rediseno: el acento del panel sale del color principal de Datos del negocio.
// Deja las variables --biz-* en :root; ui-v2.css las usa si existen.
export function usePanelAccent() {
  const { settings, loading } = useBusinessSettings();
  const primary = settings.theme.primary;

  useEffect(() => {
    if (loading || !primary) return;
    const vars = accentVariables(primary);
    if (!vars) return;
    const root = document.documentElement;
    for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
    return () => {
      for (const name of Object.keys(vars)) root.style.removeProperty(name);
    };
  }, [loading, primary]);
}
