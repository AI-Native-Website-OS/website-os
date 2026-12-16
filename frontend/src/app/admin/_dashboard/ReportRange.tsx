import { useI18n } from '@/i18n/I18nProvider';

export default function ReportRange({ value, onChange, all = false }: {
  value: string; onChange: (value: string) => void; all?: boolean;
}) {
  const { t } = useI18n();
  return <select aria-label={t('admin.ui.dashboard.period')} value={value}
    className="rounded-md border border-gray-200 bg-white px-2 py-1.5 text-sm"
    onChange={e => onChange(e.target.value)}>
    {all && <option value="">{t('admin.ui.dashboard.rangeAll')}</option>}
    {['today', 'yesterday', '7d', '30d'].map(key =>
      <option key={key} value={key}>{t('admin.ui.dashboard.range' + key[0].toUpperCase() + key.slice(1))}</option>)}
  </select>;
}
