'use client';

import { useI18n } from '@/i18n/I18nProvider';

export default function AdvisorHandoff({ onConsult }: { onConsult: () => void }) {
  const { t } = useI18n();
  return (
    <div data-advisor-handoff className="mt-3 flex flex-wrap items-center gap-3 text-sm">
      <a href="/about/#contact" className="underline underline-offset-4">{t('common.contact')}</a>
      <button type="button" className="rounded-full border border-gray-300 px-4 py-2 hover:bg-gray-100"
        onClick={onConsult}>{t('publicHome.labelConsult')}</button>
    </div>
  );
}
