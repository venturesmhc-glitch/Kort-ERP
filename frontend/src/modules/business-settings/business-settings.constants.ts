import type { BusinessSettings } from '@kort/shared';
import { KORT_COLORS } from '../../lib/palette';

// Placeholder mientras se resuelve el primer fetch (o si el fetch falla): la
// landing no debe romper por falta de datos, solo se ve generica hasta que
// carga la config real desde /admin/negocio.
export const DEFAULT_BUSINESS_SETTINGS: BusinessSettings = {
  name: 'Mi Barberia',
  tagline: '',
  logoUrl: '',
  headerImageUrl: '',
  footerImageUrl: '',
  poweredBy: { enabled: true, text: 'Sistema de gestion por Kort' },
  badge: { enabled: false, text: '', color: '', icon: '' },
  contact: {
    address: '',
    mapUrl: '',
    phone: '',
    whatsapp: '',
    email: '',
    hours: '',
    socials: { instagram: '', facebook: '', tiktok: '' },
  },
  theme: {
    ...KORT_COLORS,
    background: '#ffffff',
    text: '#1a1d21',
    mode: 'light',
  },
};
