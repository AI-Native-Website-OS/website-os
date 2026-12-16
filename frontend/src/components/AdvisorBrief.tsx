'use client';

import { useI18n } from '@/i18n/I18nProvider';
import { t } from '@/i18n/translate';
import type { ContentRecommendation } from '@/types';

type Turn = { role: string; content: string; recommendations?: { items?: ContentRecommendation[] } };

export function draftBrief(messages: Turn[], index: number) {
  const last = messages[index - 1];
  const question = last?.role === 'user' ? last.content.trim().slice(0, 400) : '';
  const items = messages[index]?.recommendations?.items || [];
  const references = items.slice(0, 3).map(item => item.title.slice(0, 100)).join(' / ');
  return [
    question && t('publicComp.briefQuestion') + question,
    references ? t('publicComp.briefReferences') + references : t('publicComp.briefManual'),
  ].filter(Boolean).join('\n');
}

type Props = {
  value: string; confirmed: boolean;
  onChange: (value: string) => void;
  onConfirm: (value: boolean) => void;
};

export default function AdvisorBrief({ value, confirmed, onChange, onConfirm }: Props) {
  const { t } = useI18n();
  return <fieldset className="space-y-2 text-sm">
    <legend className="font-semibold">{t('publicComp.briefTitle')}</legend>
    <p className="text-xs text-gray-600">{t('publicComp.briefHelp')}</p>
    <textarea data-advisor-brief="" value={value} maxLength={1500} required rows={4}
      aria-label={t('publicComp.briefTitle')} className="w-full rounded-lg border px-3 py-2"
      onChange={event => { onChange(event.target.value); onConfirm(false); }} />
    <label className="flex gap-2 items-start">
      <input className="mt-1" type="checkbox" required checked={confirmed} disabled={!value.trim()}
        onChange={event => onConfirm(event.target.checked)} />
      {t('publicComp.briefConfirm')}
    </label>
  </fieldset>;
}
