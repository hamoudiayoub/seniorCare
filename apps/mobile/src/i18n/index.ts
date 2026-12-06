import { createInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { ar } from './ar';
import { fr } from './fr';

/**
 * French and Modern Standard Arabic. Interpolation uses `{{n}}` rather than `{{count}}` on purpose:
 * i18next would otherwise need `Intl.PluralRules`, which Hermes does not ship on every platform.
 */
const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources: { fr: { translation: fr }, ar: { translation: ar } },
  lng: 'fr',
  fallbackLng: 'fr',
  interpolation: { escapeValue: false },
  returnNull: false,
});

export default i18n;
export const isRtl = (locale: string) => locale === 'ar';
