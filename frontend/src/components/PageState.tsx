'use client';

import { Loader2, AlertCircle, Inbox } from 'lucide-react';
import { useI18n } from '@/i18n/I18nProvider';

interface PageStateProps {
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  empty?: boolean;
  emptyMessage?: string;
  children?: React.ReactNode;
}

export default function PageState({ loading, error, onRetry, empty, emptyMessage, children }: PageStateProps) {
  const { t } = useI18n();
  if (loading) {
    return (
      <div className="min-h-[50vh] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-gray-400">
          <Loader2 className="w-8 h-8 animate-spin" />
          <p role="status" className="text-sm">{t('publicComp.loading')}</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-[50vh] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-gray-400">
          <AlertCircle className="w-10 h-10" />
          <p role="alert" className="text-sm text-gray-700">{error}</p>
          {onRetry && <button type="button" onClick={onRetry} className="rounded-lg bg-black px-5 py-2 text-sm text-white">
            {t('publicComp.retry')}
          </button>}
        </div>
      </div>
    );
  }

  if (empty) {
    return (
      <div className="min-h-[50vh] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-gray-400">
          <Inbox className="w-10 h-10" />
          <p className="text-sm">{emptyMessage || t('publicComp.noData')}</p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
