'use client';

import React, { createContext, useContext } from 'react';
import { Language, Translations, translations } from '@/lib/i18n';

interface I18nContextValue {
  lang: Language;
  dir: 'ltr' | 'rtl';
  t: Translations;
  setLang: (lang: Language) => void;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'en',
  dir: 'ltr',
  t: translations.en,
  setLang: () => {},
});

export function I18nProvider({
  lang,
  onChangeLang,
  children,
}: {
  lang: Language;
  onChangeLang: (lang: Language) => void;
  children: React.ReactNode;
}) {
  return (
    <I18nContext.Provider
      value={{
        lang,
        dir: lang === 'ar' ? 'rtl' : 'ltr',
        t: translations[lang],
        setLang: onChangeLang,
      }}
    >
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
