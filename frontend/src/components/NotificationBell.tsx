'use client';
import { t as buttonLabel } from '@/i18n/translate';

import { useEffect, useState, useRef, useCallback } from 'react';
import Link from 'next/link';
import { Bell, RefreshCw } from 'lucide-react';
import { adminApi } from '@/lib/adminApi';
import { useLeadDetail } from '@/app/admin/leads/LeadDetail';
import type { Lead } from '@/types';
import { useI18n } from '@/i18n/I18nProvider';
import { t as translate } from '@/i18n/translate';
import { urlToDisplayTitle } from '@/lib/pageDisplay';

export default function NotificationBell() {
  const { t } = useI18n();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const [total, setTotal] = useState(0);
  const [failed, setFailed] = useState(false);
  const openDetail = useLeadDetail();
  const bell = useRef<HTMLButtonElement>(null);
  const sequence = useRef(0);
  const fetchLatest = useCallback(async () => {
    const id = ++sequence.current;
    setLoading(true);
    try {
      const res = await adminApi.leads.list({ page: 1, size: 10, status: 'new' });
      if (res.code !== 200 || !Array.isArray(res.data?.records)) throw new Error('Pending leads unavailable');
      if (id !== sequence.current) return;
      setLeads(res.data.records);
      setTotal(res.data.total);
      setFailed(false);
    } catch {
      if (id !== sequence.current) return;
      setLeads([]);
      setTotal(0);
      setFailed(true);
    } finally {
      if (id === sequence.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchLatest();
    const timer = setInterval(fetchLatest, 30000);
    window.addEventListener('focus', fetchLatest);
    window.addEventListener('leads-changed', fetchLatest);
    const cancelPending = () => { sequence.current++; };
    return () => {
      cancelPending();
      clearInterval(timer);
      window.removeEventListener('focus', fetchLatest);
      window.removeEventListener('leads-changed', fetchLatest);
    };
  }, [fetchLatest]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  return (
    <div ref={ref} className="relative" data-report="pending" onKeyDown={e => {
      if (e.key === 'Escape') { setOpen(false); bell.current?.focus(); }
    }}>
      <button ref={bell} type="button" aria-label={buttonLabel('publicComp.notifications')}
        aria-expanded={open}
        onClick={() => { if (!open) void fetchLatest(); setOpen(!open); }}
        className="relative p-2 text-gray-500 hover:text-black hover:bg-gray-100 rounded-lg transition-colors"
      >
        <Bell className="w-5 h-5" />
        {total > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-4 px-1 h-4 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
            {total}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-80 max-w-[80vw] bg-white border border-gray-200 rounded-xl shadow-lg z-50">
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
            <span className="text-sm font-semibold text-gray-900">{t('adminComp.leads.pending')}</span>
            <button aria-label={buttonLabel('publicComp.refresh')} disabled={loading} onClick={fetchLatest} className="p-1 text-gray-400 hover:text-black transition-colors">
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
          <div className="max-h-80 overflow-y-auto">
            {failed ? <p role="alert" className="p-4 text-sm text-red-700">{t('adminComp.leads.refreshFailed')}</p>
              : loading && !leads.length ? <p className="p-4">{t('common.loading')}</p>
              : leads.length === 0 ? (
              <div className="px-4 py-8 text-center text-sm text-gray-400">{t('adminComp.leads.noRecords')}</div>
            ) : (
              leads.map((lead) => {
                const sourcePage = urlToDisplayTitle(lead.sourcePage, t('admin.ui.dashboard.pageType.home'));
                const detail = lead.requirement?.trim() || lead.interestArea?.trim() || '';
                const summary = `${lead.name || t('common.guest')}：${sourcePage}${detail ? ` · ${detail}` : ''}`;
                return (
                  <button key={lead.id} type="button" data-pending-lead={lead.id} aria-haspopup="dialog"
                    onClick={() => {
                      bell.current?.focus({ preventScroll: true });
                      setOpen(false);
                      openDetail(lead.id);
                    }}
                    className="block w-full text-left px-4 py-3 hover:bg-gray-50 border-b border-gray-50 last:border-0">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm text-gray-900 truncate min-w-0" title={summary}>{summary}</p>
                      <span className="text-[10px] text-gray-400 whitespace-nowrap">
                        {formatTime(lead.createdAt)}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
          <Link href="/admin/leads"  className="flex items-center justify-center gap-1 px-4 py-2.5 text-xs text-gray-500 hover:text-black border-t border-gray-100 transition-colors" onClick={() => setOpen(false)}>
            {t('adminComp.leads.viewAll')}
          </Link>
        </div>
      )}
    </div>
  );
}

function formatTime(dateStr: string) {
  if (!dateStr) return '—';
  const d = new Date(/(Z|[+-]\d\d:\d\d)$/.test(dateStr) ? dateStr : dateStr.replace(' ', 'T') + '+08:00');
  if (!Number.isFinite(d.getTime())) return '—';
  const now = Date.now();
  const diff = now - d.getTime();
  if (diff < 60000) return translate('adminComp.leads.justNow');
  if (diff < 3600000) return translate('adminComp.leads.minutesAgo', { n: Math.floor(diff / 60000) });
  if (diff < 86400000) return translate('adminComp.leads.hoursAgo', { n: Math.floor(diff / 3600000) });
  return d.toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric' });
}
