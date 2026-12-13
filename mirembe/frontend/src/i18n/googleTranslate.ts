import { LANGUAGE_CODES, languageByCode } from './languages';

const SCRIPT_ID = 'google-translate-script';

function readCookie(): string | null {
  const match = document.cookie.match(/(?:^|; )googtrans=([^;]*)/);
  if (!match?.[1]) return null;
  const value = decodeURIComponent(match[1]);
  return value && value !== '/en/en' ? value : null;
}

function writeCookie(value: string | null) {
  const base = value ? `googtrans=${value}` : 'googtrans=';
  const expires = value ? '' : ';expires=Thu, 01 Jan 1970 00:00:00 GMT';
  document.cookie = `${base};path=/${expires}`;
  const host = location.hostname;
  if (host && host !== 'localhost' && host !== '127.0.0.1') {
    document.cookie = `${base};path=/;domain=${host}${expires}`;
  }
}

function desiredCookie(code: string): string | null {
  const google = languageByCode(code).googleCode;
  return google && google !== 'en' ? `/en/${google}` : null;
}

/** Aligns the Google Translate cookie with the saved language. Reloads once when it changes. */
export function syncGoogleTranslateCookie(code?: string | null) {
  const selected = languageByCode(code ?? storedLanguage()).code;
  const desired = desiredCookie(selected);
  if (readCookie() === desired) return;
  writeCookie(desired);
  if (readCookie() === desired) location.reload();
}

function storedLanguage(): string | undefined {
  try {
    const value = localStorage.getItem('mirembe.language')?.toLowerCase().split('-')[0];
    return value && LANGUAGE_CODES.includes(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The website translator applies two-letter codes from the cookie on its own.
 * Acholi is a three-letter code (`ach`). The cookie is not enough: the hidden
 * Google menu has to be set, or the page stays in English.
 */
function applyGoogleCombo() {
  const google = languageByCode(storedLanguage()).googleCode;
  if (!google || google === 'en') return;
  const started = Date.now();
  const timer = window.setInterval(() => {
    const combo = document.querySelector<HTMLSelectElement>('select.goog-te-combo');
    if (!combo) {
      if (Date.now() - started > 8000) window.clearInterval(timer);
      return;
    }
    window.clearInterval(timer);
    if (combo.value === google) return;
    if (![...combo.options].some((option) => option.value === google)) {
      const option = document.createElement('option');
      option.value = google;
      option.text = google;
      combo.add(option);
    }
    combo.value = google;
    combo.dispatchEvent(new Event('change'));
  }, 250);
}

/** Loads Google’s page translator. The cookie chooses Luganda, Acholi, Kiswahili, or Rukiga for Runyankole. */
export function loadGoogleTranslate() {
  applyGoogleCombo();
  if (document.getElementById(SCRIPT_ID) || document.getElementById('google_translate_element') === null) return;
  const init = () => {
    const google = window.google;
    if (!google?.translate?.TranslateElement) return;
    new google.translate.TranslateElement(
      { pageLanguage: 'en', includedLanguages: 'en,lg,ach,sw,cgg', autoDisplay: false },
      'google_translate_element',
    );
    applyGoogleCombo();
  };
  window.googleTranslateElementInit = init;
  const script = document.createElement('script');
  script.id = SCRIPT_ID;
  script.src = 'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit';
  script.async = true;
  document.body.appendChild(script);
}

declare global {
  interface Window {
    googleTranslateElementInit?: () => void;
    google?: { translate: { TranslateElement: new (options: object, elementId: string) => void } };
  }
}
