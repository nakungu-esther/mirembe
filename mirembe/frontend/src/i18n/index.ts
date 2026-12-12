import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import { LANGUAGE_CODES } from './languages';

const NAMESPACES = ['common', 'navigation', 'status', 'categories', 'public', 'forms', 'errors', 'phrases'] as const;

/** Other languages start empty. Missing keys fall back to English instead of showing a key. */
function emptyCatalog() {
  return Object.fromEntries(NAMESPACES.map((ns) => [ns, {}]));
}

const localeFiles = import.meta.glob('./locales/*/*.json', { eager: true, import: 'default' }) as Record<string, Record<string, string>>;

const resources: Record<string, Record<string, Record<string, string>>> = Object.fromEntries(
  LANGUAGE_CODES.map((code) => [code, emptyCatalog()]),
);

for (const [path, catalog] of Object.entries(localeFiles)) {
  const match = /\/locales\/([^/]+)\/([^/]+)\.json$/.exec(path);
  if (!match) continue;
  const code = match[1];
  const namespace = match[2];
  if (!code || !namespace || !LANGUAGE_CODES.includes(code) || !NAMESPACES.includes(namespace as (typeof NAMESPACES)[number])) continue;
  resources[code]![namespace] = catalog;
}

function storedLanguage(): string | undefined {
  try {
    const value = localStorage.getItem('mirembe.language')?.toLowerCase().split('-')[0];
    return value && LANGUAGE_CODES.includes(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

const stored = storedLanguage();

void i18n.use(LanguageDetector).use(initReactI18next).init({
  resources,
  ...(stored ? { lng: stored } : {}),
  fallbackLng: 'en',
  supportedLngs: LANGUAGE_CODES,
  nonExplicitSupportedLngs: true,
  load: 'languageOnly',
  ns: [...NAMESPACES],
  defaultNS: 'common',
  returnEmptyString: false,
  interpolation: { escapeValue: false },
  detection: {
    order: ['localStorage', 'navigator'],
    lookupLocalStorage: 'mirembe.language',
    caches: ['localStorage'],
  },
  react: { useSuspense: false },
});

export const TRANSLATION_NAMESPACES = NAMESPACES;
export default i18n;
