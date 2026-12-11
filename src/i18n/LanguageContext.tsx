import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { translations } from './translations';
import type { Language } from './translations';

type TranslationType = typeof translations.en;

interface LanguageContextType {
  lang: Language;
  setLang: (lang: Language) => void;
  t: TranslationType;
}

const STORAGE_KEY = 'ouf_lang';
const VALID_LANGS: ReadonlySet<string> = new Set(['en', 'fr', 'es']);

function detectInitialLang(): Language {
  try {
    const urlLang = new URLSearchParams(window.location.search).get('lang');
    if (urlLang && VALID_LANGS.has(urlLang)) {
      return urlLang as Language;
    }
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored && VALID_LANGS.has(stored)) {
      return stored as Language;
    }
  } catch {
    // ignore storage errors in restricted contexts
  }
  return 'fr';
}

const LanguageContext = createContext<LanguageContextType | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>(detectInitialLang);

  const setLang = (next: Language) => {
    setLangState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const value = {
    lang,
    setLang,
    t: translations[lang],
  };

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
}
