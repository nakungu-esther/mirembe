import { useTranslation } from 'react-i18next';
import { LANGUAGES, languageByCode } from '@/i18n/languages';
import { useLanguage } from '@/i18n/LanguageProvider';
import { translateText } from '@/i18n/translate';
import { cn } from '@/lib/utils';

/** Chooses the language for this browser and keeps the current page. */
export function LanguageSwitcher({ className }: { className?: string }) {
  const language = useLanguage();
  const { i18n } = useTranslation();
  const current = languageByCode(language);
  const incomplete = translateText('This language is not fully translated yet. Missing text is shown in English.');
  return (
    <label className={cn('inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted', className)}>
      <span className="sr-only">{translateText('Language')}</span>
      <select
        aria-label={translateText('Language')}
        title={current.complete ? current.endonym : `${current.endonym}. ${incomplete}`}
        value={current.code}
        onChange={(event) => void i18n.changeLanguage(event.target.value)}
        className="h-8 max-w-36 rounded-lg border border-mist-300 bg-white px-2 text-xs font-semibold text-ink"
      >
        {LANGUAGES.map((item) => (
          <option key={item.code} value={item.code}>{item.endonym}</option>
        ))}
      </select>
    </label>
  );
}
