'use client';

import { createContext, useContext, useEffect, useState, ReactNode, useCallback } from 'react';
import { localized } from './resolve';
import { zh, en } from './messages';
import { setLocale as setStoreLocale } from '@/lib/localeStore';

export type Locale = 'zh' | 'en';

const STORAGE_KEY = 'site_locale';
const DICTS: Record<Locale, unknown> = { zh, en };

interface I18nContextValue {
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: (key: string, params?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue>({
  locale: 'zh',
  setLocale: () => {},
  t: (k: string) => localized(DICTS, 'zh', k),
});

function getInitialLocale(): Locale {
  if (typeof window === 'undefined') return 'zh';
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'zh') return saved;
  } catch {}
  return 'zh';
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(getInitialLocale);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, locale);
    } catch {}
    document.documentElement.lang = locale === 'en' ? 'en' : 'zh-CN';
    setStoreLocale(locale);
  }, [locale]);

  const t = useCallback(
    (key: string, params?: Record<string, string | number>): string => {
      return localized(DICTS, locale, key, params);
    },
    [locale]
  );

  const setLocale = useCallback(
    (l: Locale) => {
      if (l === locale) return;
      setLocaleState(l);
      setStoreLocale(l);
      try {
        localStorage.setItem(STORAGE_KEY, l);
      } catch {}
      // 切换语言后整页刷新，重新按新语言拉取内容译文
      if (typeof window !== 'undefined') {
        window.location.reload();
      }
    },
    [locale]
  );

  return (
    <I18nContext.Provider value={{ locale, setLocale, t }}>{children}</I18nContext.Provider>
  );
}

export function useI18n() {
  return useContext(I18nContext);
}