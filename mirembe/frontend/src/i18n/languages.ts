/**
 * BCP 47 language tags checked against ISO 639.
 * en, lg and sw have ISO 639-1 codes. Runyankole, Ateso and Acholi have no two-letter code;
 * their ISO 639-3 codes (nyn, teo, ach) are the correct BCP 47 primary language subtags.
 * Number and date formatting uses a Uganda locale when the browser supports it, otherwise en-UG.
 * Currency stays UGX.
 */
export interface LanguageDefinition {
  code: string;
  /** Name in that language, so people can find it without reading the current language. */
  endonym: string;
  englishName: string;
  intlLocale: string;
  /** True only when the catalogues are professionally verified and complete. */
  complete: boolean;
  /**
   * Google Translate language code.
   * Runyankole itself is not in Google Translate. Rukiga (`cgg`) is the language Google does offer.
   * Null when Google has no model to use.
   */
  googleCode: string | null;
}

export const LANGUAGES: LanguageDefinition[] = [
  { code: 'en', endonym: 'English', englishName: 'English', intlLocale: 'en-UG', complete: true, googleCode: 'en' },
  { code: 'lg', endonym: 'Luganda', englishName: 'Luganda', intlLocale: 'lg', complete: false, googleCode: 'lg' },
  { code: 'nyn', endonym: 'Runyankole', englishName: 'Runyankole', intlLocale: 'nyn', complete: false, googleCode: 'cgg' },
  { code: 'teo', endonym: 'Ateso', englishName: 'Ateso', intlLocale: 'teo', complete: false, googleCode: null },
  { code: 'ach', endonym: 'Acholi', englishName: 'Acholi', intlLocale: 'ach', complete: false, googleCode: 'ach' },
  { code: 'sw', endonym: 'Kiswahili', englishName: 'Swahili', intlLocale: 'sw', complete: false, googleCode: 'sw' },
];

export const LANGUAGE_CODES = LANGUAGES.map((language) => language.code);

export function languageByCode(code: string | undefined): LanguageDefinition {
  const primary = (code ?? 'en').toLowerCase().split('-')[0] ?? 'en';
  return LANGUAGES.find((language) => language.code === primary) ?? LANGUAGES[0]!;
}

/** Locale Intl can format with. Unsupported language tags fall back to en-UG. */
export function intlLocale(code: string | undefined): string {
  const language = languageByCode(code);
  try {
    const supported = Intl.NumberFormat.supportedLocalesOf([language.intlLocale]);
    if (supported.length > 0) return supported[0]!;
  } catch {
    // The runtime rejected the tag.
  }
  return 'en-UG';
}
