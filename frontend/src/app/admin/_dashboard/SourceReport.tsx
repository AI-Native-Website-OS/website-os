'use client';

import { useEffect, useState } from 'react';
import { adminApi, type Analytics } from '@/lib/adminApi';
import { useI18n } from '@/i18n/I18nProvider';
import ReportRange from './ReportRange';

export default function SourceReport() {
  const { t } = useI18n();
  const label = (key: string) => t('admin.ui.dashboard.' + key);
  const [range, setRange] = useState('today');
  const [data, setData] = useState<Analytics>();
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    setData(undefined);
    setFailed(false);
    adminApi.stats.analytics(range).then(res => {
      if (res.code !== 200 || !res.data) throw new Error('Report unavailable');
      if (active) setData(res.data);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [range, attempt]);

  return <section data-report="sources" className="mb-6 rounded-lg border border-gray-200 bg-white p-5 text-sm">
    <div className="mb-4 flex items-center justify-between gap-3">
      <h2 className="font-semibold">{label('analysisTitle')}</h2>
      <ReportRange value={range} onChange={setRange} />
    </div>
    {failed && <p role="alert">{label('reportError')}
      <button onClick={() => retry(n => n + 1)} className="ml-3 underline">{t('publicComp.retry')}</button>
    </p>}
    {!data && !failed && <p aria-busy="true">{t('common.loading')}</p>}
    {data && <>
      <dl className="mb-4 flex flex-wrap gap-x-6 gap-y-3 rounded-md bg-slate-50 px-4 py-3">
        {Object.entries({ PV: data.pages.reduce((n, p) => n + p.visits, 0), UV: data.uv,
          [label('metricDownloads')]: data.downloads, [label('whitepaper')]: data.whitepapers,
          [label('questions')]: data.questions }).map(([name, n]) =>
          <div key={name}><dt className="text-xs text-gray-600">{name}</dt><dd className="font-semibold">{n}</dd></div>)}
      </dl>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="max-h-72 overflow-auto">
          <h3 className="font-medium">{label('referrals')}</h3>
          {!data.channels.length && <p>{label('trafficEmpty')}</p>}
          <ul>{data.channels.map(c => <li className="flex justify-between gap-3 border-b py-2" key={c.domain}>
            <span className="break-all">{c.ai && <b className="mr-2 text-blue-700">AI</b>}
              {c.domain === 'direct' ? t('admin.ui.stats.visitDirect') :
                c.domain === 'internal' ? label('internalSource') : c.domain}</span><span>{c.visits}</span>
          </li>)}</ul>
        </div>
        <div className="max-h-72 overflow-auto lg:col-span-2">
          <table className="w-full text-right" aria-label={label('analysisTitle')}>
            <thead className="sticky top-0 bg-white"><tr>
              <th className="text-left">{label('topPagesPage')}</th><th>PV</th>
              {data.canReadLeads && <><th>{label('metricLeads')}</th><th>{label('ratio')}</th></>}
            </tr></thead>
            <tbody>{data.pages.map(row => <tr key={row.path} className="border-b">
              <th scope="row" className="max-w-xs break-words py-2 text-left font-normal" title={row.path}>
                {row.path === '未知' ? t('common.unknown') : row.pageTitle || row.path}</th><td>{row.visits}</td>
              {data.canReadLeads && <><td>{row.leads}</td>
                <td>{row.visits && row.leads != null ? (100 * row.leads / row.visits).toFixed(1) + '%' : '—'}</td></>}
            </tr>)}</tbody>
          </table>
        </div>
      </div>
      <p className="mt-4 text-xs leading-5 text-gray-600">{label('ratioHelp')}</p>
    </>}
  </section>;
}
