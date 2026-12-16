'use client';

import { useEffect, useState } from 'react';
import api from '@/lib/api';
import { useI18n } from '@/i18n/I18nProvider';

export function useHomeList<T>(path: string, size = 0) {
  const { locale } = useI18n();
  const [items, setItems] = useState<T[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setStatus('loading');
    api.get(path, { signal, params: size ? { page: 1, size, locale } : { locale } }).then(response => {
      if (signal.aborted) return;
      const data = size ? response.data?.records : response.data;
      const code = (response as { code?: number }).code;
      if ((code !== undefined && code !== 200) || !Array.isArray(data) || data.some(item => !item || typeof item !== 'object')) {
        throw new Error('Invalid list');
      }
      setItems(data);
      setStatus('ready');
    }).catch(() => {
      if (!signal.aborted) setStatus('failed');
    });
    return () => controller.abort();
  }, [path, size, attempt, locale]);
  return {
    items,
    loading: status === 'loading',
    ready: status === 'ready',
    failed: status === 'failed',
    retry: () => setAttempt(n => n + 1),
  };
}

export function HomeRetry({ source, name }: {
  source: { failed: boolean; retry: () => void };
  name: string;
}) {
  const { t } = useI18n();
  if (!source.failed) return null;
  return (
    <div role="alert" className="mx-auto my-4 flex max-w-xl items-center justify-between gap-4 rounded-lg bg-amber-50 px-5 py-3 text-sm text-amber-950">
      <span>{t('publicHome.sectionFailed', { name })}</span>
      <button type="button" className="shrink-0 rounded-lg border border-amber-800 px-4 py-2" onClick={source.retry}>
        {t('publicComp.retry')}
      </button>
    </div>
  );
}
