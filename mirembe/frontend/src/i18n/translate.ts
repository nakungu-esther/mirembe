import i18n, { TRANSLATION_NAMESPACES } from './index';

/**
 * Looks up an English string in the catalogues for the active language.
 * A missing or blank entry stays in English. Database identifiers and names are not passed here.
 */
export function translateText(text: string): string {
  const language = (i18n.language ?? 'en').toLowerCase().split('-')[0] ?? 'en';
  if (!text || language === 'en') return text;
  for (const ns of TRANSLATION_NAMESPACES) {
    const value = i18n.getResource(language, ns, text);
    if (typeof value === 'string' && value.trim()) return value;
  }
  return text;
}
