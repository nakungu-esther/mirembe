import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import i18n from './index';
import { loadGoogleTranslate } from './googleTranslate';
import { languageByCode } from './languages';

const LanguageContext = createContext('en');

/** Re-renders the app when the language changes, and sets the document language. */
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState(() => languageByCode(i18n.language).code);
  useEffect(() => {
    const apply = () => {
      const selected = languageByCode(i18n.language).code;
      setLanguage(selected);
      document.documentElement.lang = selected;
    };
    let stored: string | null = null;
    try { stored = localStorage.getItem('mirembe.language'); } catch { stored = null; }
    const preferred = languageByCode(stored ?? i18n.language).code;
    if (languageByCode(i18n.language).code !== preferred) void i18n.changeLanguage(preferred);
    apply();
    loadGoogleTranslate();
    i18n.on('languageChanged', apply);
    return () => {
      i18n.off('languageChanged', apply);
    };
  }, []);
  return <LanguageContext.Provider value={language}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  return useContext(LanguageContext);
}
