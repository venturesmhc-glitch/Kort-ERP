import { useLayoutEffect } from 'react';
import { paletteOverrides } from '../lib/palette';
import { useBusinessSettings } from '../modules/business-settings/BusinessSettingsContext';
import { useTheme } from '../theme/ThemeProvider';

// Aplica los colores de "Datos del negocio" sobre la paleta base, igual en todo
// el sistema: panel (agenda incluida) y paginas publicas.
export function useBusinessTheme() {
  const { settings, loading } = useBusinessSettings();
  const { theme } = useTheme();
  const { primary, accent } = settings.theme;

  useLayoutEffect(() => {
    // Hasta tener la config real se ve la paleta base, sin saltos de color.
    if (loading) return;
    const root = document.documentElement;
    const overrides = paletteOverrides({ primary, accent }, theme);
    for (const [name, value] of Object.entries(overrides)) root.style.setProperty(name, value);
    return () => {
      for (const name of Object.keys(overrides)) root.style.removeProperty(name);
    };
  }, [loading, primary, accent, theme]);
}
