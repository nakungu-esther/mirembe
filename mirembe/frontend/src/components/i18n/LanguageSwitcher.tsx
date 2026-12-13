import { useTranslation } from 'react-i18next';
import { LANGUAGES, languageByCode } from '@/i18n/languages';
import { syncGoogleTranslateCookie } from '@/i18n/googleTranslate';
import { useLanguage } from '@/i18n/LanguageProvider';
import { translateText } from '@/i18n/translate';
import { cn } from '@/lib/utils';

/** Chooses the language for this browser and keeps the current page. */
export function LanguageSwitcher({ className }: { className?: string }) {
  const language = useLanguage();
  const { i18n } = useTranslation();
  const current = languageByCode(language);
  const note = current.googleCode === null
    ? current.endonym
    : current.code === 'en'
      ? current.endonym
      : current.code === 'nyn'
        ? 'Runyankole. Google Translate uses Rukiga, the language it does offer. This is not a checked human translation.'
        : `${current.endonym}. Translated by Google. This is not a checked human translation.`;
  return (
    <label className={cn('notranslate inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted', className)}>
      <span className="sr-only">{translateText('Language')}</span>
      <select
        aria-label={translateText('Language')}
        title={note}
        value={current.code}
        onChange={(event) => {
          const code = event.target.value;
          try { localStorage.setItem('mirembe.language', code); } catch { /* private browsing */ }
          syncGoogleTranslateCookie(code);
          void i18n.changeLanguage(code);
        }}
        className="h-11 w-full min-w-0 max-w-full rounded-lg border border-mist-300 bg-white px-2 text-base font-semibold text-ink sm:h-8 sm:text-xs"
      >
        {LANGUAGES.map((item) => (
          <option key={item.code} value={item.code}>{item.endonym}</option>
        ))}
      </select>
    </label>
  );
}
