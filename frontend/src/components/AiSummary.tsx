'use client';

import { useI18n } from '@/i18n/I18nProvider';

export default function AiSummary({ summary }: { summary?: string }) {
  const { t } = useI18n();
  if (!summary?.trim()) return null;
  return <aside id="ai-summary" className="mb-8 rounded-r-xl border-l-4 border-slate-400 bg-slate-50 px-5 py-4">
    <a href="#ai-summary" className="text-sm font-semibold text-slate-700 hover:underline">
      {t('publicComp.aiSummaryTitle')}
    </a>
    <p className="mt-2 whitespace-pre-line break-words leading-7 text-slate-800">{summary}</p>
  </aside>;
}
