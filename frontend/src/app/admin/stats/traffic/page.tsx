'use client';
import ReportRange from '../../_dashboard/ReportRange';

import { useEffect, useState } from 'react';
import { locationLabel } from '@/lib/location';
import { adminApi } from '@/lib/adminApi';
import { PageResult, VisitSummary, DashboardStats, TrendPoint, HourlyPoint } from '@/types';
import { Eye, Users, TrendingUp } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar } from 'recharts';
import { useI18n } from '@/i18n/I18nProvider';

export default function TrafficAnalysis() {
  const { t } = useI18n();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [trend, setTrend] = useState<TrendPoint[]>([]);
  const [hourly, setHourly] = useState<HourlyPoint[]>([]);
  const [loading, setLoading] = useState(true);

  const [attempt, reload] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setFailed(false);
    Promise.all([
      adminApi.stats.dashboard(),
      adminApi.stats.weeklyTrend(),
      adminApi.stats.hourlyDistribution(),
    ]).then(([s, t, h]) => {
      if (!active) return;
      if ([s, t, h].some(r => r.code !== 200 || !r.data)) throw new Error('Traffic unavailable');
      setStats(s.data);
      setTrend(t.data);
      setHourly(h.data);
    }).catch(() => { if (active) setFailed(true); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [attempt]);

  if (failed) return <><p role="alert" className="mb-4">{t('admin.ui.dashboard.reportError')}
    <button className="ml-3 underline" onClick={() => reload(n => n + 1)}>{t('publicComp.retry')}</button>
  </p><Visits /></>;

  if (loading) return <div className="flex justify-center py-12"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-black"></div></div>;

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 mb-6">{t('admin.ui.stats.trafficTitle')}</h1>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
        {[
          { label: t('admin.ui.stats.trafficCardPv'), value: stats?.todayViews || 0, icon: Eye, color: 'bg-blue-50 text-blue-600' },
          { label: t('admin.ui.stats.trafficCardUv'), value: stats?.todayUniqueVisitors || 0, icon: Users, color: 'bg-green-50 text-green-600' },
          { label: t('admin.ui.stats.trafficCardSubmits'), value: stats?.todayFormSubmits || 0, icon: TrendingUp, color: 'bg-orange-50 text-orange-600' },
        ].map(card => (
          <div key={card.label} className="bg-white rounded-xl border border-gray-200 p-6">
            <div className="flex items-center justify-between">
              <div><p className="text-sm text-gray-500">{card.label}</p><p className="text-2xl font-bold text-gray-900 mt-1">{card.value}</p></div>
              <div className={`p-3 rounded-lg ${card.color}`}><card.icon className="w-5 h-5" /></div>
            </div>
          </div>
        ))}
      </div>

      <Visits />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <div className="bg-white rounded-xl border border-gray-200 p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">{t('admin.ui.stats.weekTrend')}</h3>
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={trend.map(d => ({ ...d, name: d.date.slice(5) }))}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="name" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} />
              <Tooltip />
              <Line type="monotone" dataKey="pageViews" stroke="#000000" strokeWidth={2} name={t('admin.ui.stats.lineNameViews')} />
              <Line type="monotone" dataKey="uniqueVisitors" stroke="#666666" strokeWidth={2} name={t('admin.ui.stats.lineNameVisitors')} />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-white rounded-xl border border-gray-200 p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">{t('admin.ui.stats.hourlyDist')}</h3>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={hourly.map(h => ({ ...h, name: `${h.hour}:00` }))}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 12 }} />
              <Tooltip />
              <Bar dataKey="visits" fill="#000000" radius={[4, 4, 0, 0]} name={t('admin.ui.stats.barNameVisits')} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}


function Visits() {
  const [range, setRange] = useState('');
  const { t } = useI18n();
  const [page, setPage] = useState(1);
  const [attempt, retry] = useState(0);
  const [data, setData] = useState<PageResult<VisitSummary> | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setFailed(false);
    setData(null);
    adminApi.stats.visits(page, 20, range || undefined).then(res => {
      if (res.code !== 200 || !Array.isArray(res.data?.records)) throw new Error('Visits unavailable');
      if (active) setData(res.data);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [page, attempt, range]);

  const title = t('admin.ui.stats.visitTable');
  return (
    <section className="mb-8 rounded-xl border border-gray-200 bg-white p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        <ReportRange all value={range} onChange={v => { setPage(1); setRange(v); }} />
      </div>
      {failed && <p role="alert">{t('admin.ui.stats.visitFailed')}
        <button onClick={() => retry(n => n+1)} className="ml-3 underline">{t('publicComp.retry')}</button>
      </p>}
      {!failed && !data && <div aria-busy="true" className="h-16 animate-pulse bg-gray-100" />}
      {data && !data.records.length && <p>{t('admin.ui.stats.visitEmpty')}</p>}
      {data && data.records.length > 0 && (
        <div className="overflow-auto">
          <table aria-label={title} className="w-full min-w-[660px] text-left text-sm">
            <thead><tr>{['visitWhen','visitPage','visitSource','visitIdentity'].map(field => (
              <th key={field} scope="col" className="px-3 py-2 text-gray-600">{t('admin.ui.stats.'+field)}</th>
            ))}
              <th scope="col" className="px-3 py-2">{t('admin.ui.leads.fieldIp')}</th>
              <th scope="col" className="px-3 py-2">{t('admin.ui.leads.fieldCity')}</th>
            </tr></thead>
            <tbody>{data.records.map(row => (
              <tr key={row.id} className="border-t border-gray-100">
                <td className="whitespace-nowrap px-3 py-3">{row.visitTime?.replace('T',' ').slice(0,19)}</td>
                <td className="max-w-xs break-words px-3 py-3" title={row.pageUrl}>{row.pageTitle || row.pageUrl}</td>
                <td className="max-w-xs break-words px-3 py-3" title={row.refererTitle ? row.referer : undefined}>
                  {row.refererTitle || row.referer || t('admin.ui.stats.visitDirect')}
                </td>
                <td className="whitespace-nowrap px-3 py-3">{t(row.signedIn ? 'admin.ui.stats.visitSigned' : 'admin.ui.stats.visitGuest')}</td>
                <td className="px-3 py-3 font-mono">{row.ipAddress || '-'}</td>
                <td className="px-3 py-3">{locationLabel(row, t('common.unknown'))}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {data && (page > 1 || data.pages > 1) && (
        <div className="mt-4 flex items-center justify-end gap-4 text-sm">
          <button disabled={page===1} onClick={() => setPage(page-1)}>{t('admin.ui.stats.visitPrev')}</button>
          <span>{page} / {data.pages}</span>
          <button disabled={page>=data.pages} onClick={() => setPage(page+1)}>{t('admin.ui.stats.visitNext')}</button>
        </div>
      )}
    </section>
  );
}
