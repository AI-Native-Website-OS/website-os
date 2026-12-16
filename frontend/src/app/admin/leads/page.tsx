'use client';
import AssignLead from './AssignLead';
import { useLeadDetail, useLeadFields } from './LeadDetail';
import { locationLabel } from '@/lib/location';
import { showToast, operationToast } from '@/lib/toast';
import Pagination from '@/components/Pagination';
import { useConfirm } from '@/components/ConfirmDialog';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { adminApi } from '@/lib/adminApi';
import api from '@/lib/api';
import { Lead, PageResult, LeadFilterOptions } from '@/types';
import { useI18n } from '@/i18n/I18nProvider';
import {
  Search, Eye, Download, ArrowUpDown, ArrowUp, ArrowDown, Trash2, Calendar, UserPlus
} from 'lucide-react';

const STATUS_CYCLE = ['new', 'contacted', 'qualified', 'quoted', 'closed', 'invalid'];

const SORTABLE_COLS = [
  { key: 'name', labelKey: 'admin.ui.leads.fieldName' },
  { key: 'company', labelKey: 'admin.ui.leads.fieldCompany' },
  { key: 'phone', labelKey: 'admin.ui.leads.fieldPhone' },
  { key: 'status', labelKey: 'admin.ui.leads.colStatus' },
  { key: 'createdAt', labelKey: 'admin.ui.leads.fieldCreatedAt' },
];

export default function AdminLeads() {
  const { confirm, ConfirmDialog } = useConfirm();
  const [data, setData] = useState<PageResult<Lead> | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const sequence = useRef(0);
  const { t } = useI18n();
  const { user, loading: authLoading, hasPermission } = useAuth();
  const admin = user?.role === 'SUPER_ADMIN';
  const readable = admin || (user?.role === 'SALES' && hasPermission('lead:view'));
  const editable = admin || hasPermission('lead:update');
  const { statusLabel, statusColor, salesFields, salesLabels, sourcePageLabel } = useLeadFields();
  const openDetail = useLeadDetail();
  const [assignment, setAssignment] = useState<Lead | null>(null);
  const [assigned, setAssigned] = useState(false);
  const [notice, setNotice] = useState<'success' | 'error' | null>(null);
  const changing = useRef(false);
  const notify = (ok: boolean) => {
    const type = ok ? 'success' : 'error';
    setNotice(type);
    operationToast(t(ok ? 'adminComp.leads.saved' : 'adminComp.leads.rejected'), type);
    if (ok) window.dispatchEvent(new Event('leads-changed'));
  };
  const [page, setPage] = useState(1);
  const [keyword, setKeyword] = useState('');
  const [debouncedKeyword, setDebouncedKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [nameFilter, setNameFilter] = useState('');
  const [companyFilter, setCompanyFilter] = useState('');
  const [phoneFilter, setPhoneFilter] = useState('');
  const [sourcePageFilter, setSourcePageFilter] = useState('');
  const [ipFilter, setIpFilter] = useState('');
  const [locationFilter, setLocationFilter] = useState('');
  const [filterOptions, setFilterOptions] = useState<LeadFilterOptions | null>(null);
  const [sortBy, setSortBy] = useState('');
  const [sortOrder, setSortOrder] = useState('asc');
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  const loadData = useCallback(async () => {
    const current = ++sequence.current;
    if (!readable) return;
    setFailed(false);
    setLoading(true);
    setData(null);
    setSelectedIds(new Set());
    try {
      const res = await adminApi.leads.list({
        page, size: 10,
        keyword: debouncedKeyword || undefined,
        status: statusFilter || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        name: nameFilter || undefined,
        company: companyFilter || undefined,
        phone: phoneFilter || undefined,
        sourcePage: sourcePageFilter || undefined,
        ipAddress: ipFilter || undefined,
        location: locationFilter || undefined,
        sortBy: sortBy || undefined,
        sortOrder,
      });
      if (current !== sequence.current) return;
      if (res.code !== 200 || !Array.isArray(res.data?.records)) throw new Error('Lead list unavailable');
      if (page > 1 && page > res.data.pages) {
        setPage(Math.max(1, res.data.pages));
        return;
      }
      setData(res.data);
    } catch {
      if (current !== sequence.current) return;
      setFailed(true);
    } finally { if (current === sequence.current) setLoading(false); }
  }, [readable, page, sortBy, sortOrder, debouncedKeyword, statusFilter, startDate, endDate, nameFilter, companyFilter, phoneFilter, sourcePageFilter, ipFilter, locationFilter]);

  useEffect(() => {
    void loadData();
    const cancelPending = () => { sequence.current++; };
    return cancelPending;
  }, [loadData]);

  useEffect(() => {
    const onChanged = (event: Event) => {
      if (!(event instanceof CustomEvent) || !['assigned', 'followed'].includes(event.detail)) return;
      setAssigned(event.detail === 'assigned');
      setNotice(null);
      void loadData();
    };
    window.addEventListener('leads-changed', onChanged);
    return () => window.removeEventListener('leads-changed', onChanged);
  }, [loadData]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedKeyword(keyword), 300);
    return () => clearTimeout(timer);
  }, [keyword]);

  useEffect(() => {
    if (!readable) return;
    adminApi.leads.filterOptions()
      .then(res => setFilterOptions(res.data || null))
      .catch(() => setFilterOptions(null));
  }, [readable]);

  const handleSort = (key: string) => {
    if (sortBy === key) {
      if (sortOrder === 'asc') { setSortOrder('desc'); }
      else { setSortBy(''); setSortOrder('asc'); }
    } else {
      setSortBy(key);
      setSortOrder('asc');
    }
  };

  const mutate = async (action: () => Promise<{code: number}>) => {
    if (changing.current) return;
    changing.current = true;
    setAssigned(false);
    setNotice(null);
    try {
      const result = await action();
      if (result.code !== 200) throw new Error('Action rejected');
      notify(true);
      await loadData();
    } catch {
      notify(false);
    } finally {
      changing.current = false;
    }
  };

  const handleStatusChange = (id: number, status: string) =>
    mutate(() => adminApi.leads.updateStatus(id, status));

  const handleDelete = async (id: number) => {
    if (await confirm(t('admin.ui.leads.deleteConfirm'))) await mutate(() => adminApi.leads.delete(id));
  };

  const handleBatchStatus = async (status: string) => {
    if (selectedIds.size === 0) return;
    if (!(await confirm(t('admin.ui.leads.batchStatusConfirm').replace('{n}', String(selectedIds.size)).replace('{label}', statusLabel(status))))) return;
    await mutate(() => adminApi.leads.batchUpdateStatus(Array.from(selectedIds), status));
  };

  const handleBatchDelete = async () => {
    if (selectedIds.size === 0) return;
    if (!(await confirm(t('admin.ui.leads.batchDeleteConfirm').replace('{n}', String(selectedIds.size))))) return;
    await mutate(() => adminApi.leads.batchDelete(Array.from(selectedIds)));
  };

  const toggleSelect = (id: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (!data?.records) return;
    if (selectedIds.size === data.records.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(data.records.map(r => r.id)));
    }
  };

  useEffect(() => {
    if (!readable) return;
    const fromNotice = () => {
      const match = /^#lead-([1-9][0-9]*)$/.exec(window.location.hash);
      if (!match || !Number.isSafeInteger(Number(match[1]))) return;
      history.replaceState(history.state, '', window.location.pathname + window.location.search);
      openDetail(Number(match[1]));
    };
    fromNotice();
    window.addEventListener('hashchange', fromNotice);
    return () => window.removeEventListener('hashchange', fromNotice);
  }, [readable, openDetail]);

  const handleExport = async () => {
    if (selectedIds.size === 0) {
      showToast(t('admin.ui.leads.exportAlert'), 'error');
      return;
    }
    try {
      const blob = await api.get<Blob, Blob>('/admin/leads/export', {
        params: { ids: Array.from(selectedIds).join(',') },
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = t('adminPages.leads.exportFileName', { date: new Date().toISOString().slice(0, 10) });
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
      showToast(t('admin.ui.leads.exportFail'), 'error');
    }
  };

  const SortIcon = ({ col }: { col: string }) => {
    if (sortBy !== col) return <ArrowUpDown className="w-3.5 h-3.5 text-gray-200" />;
    return sortOrder === 'asc' ? <ArrowUp className="w-3.5 h-3.5 text-black" /> : <ArrowDown className="w-3.5 h-3.5 text-black" />;
  };

  if (authLoading) return null;
  if (!readable) return <p role="alert">{t('admin.ui.leads.accessDenied')}</p>;

  return (
    <div>
      {ConfirmDialog}
      {admin && assignment && <AssignLead lead={assignment} onClose={() => setAssignment(null)} />}
      {notice && <p data-feedback={notice} role={notice === 'error' ? 'alert' : 'status'} className="mb-3 text-sm">
        {t(notice === 'success' ? 'adminComp.leads.saved' : 'adminComp.leads.rejected')}
      </p>}
      {assigned && <p role="status" className="mb-4 text-green-800">{t('admin.ui.leads.assignedOk')}</p>}
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900">{t('admin.page.leads')}</h1>
        <div className="flex items-center gap-2">
          {editable && selectedIds.size > 0 && (
            <div className="flex items-center gap-2 mr-2">
              <span className="text-sm text-gray-500">{t('admin.ui.leads.selectedCount').replace('{n}', String(selectedIds.size))}</span>
              <select onChange={e => handleBatchStatus(e.target.value)} value="" className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm">
                <option value="" disabled>{t('admin.ui.leads.batchStatus')}</option>
                {STATUS_CYCLE.map(k => <option key={k} value={k}>{statusLabel(k)}</option>)}
              </select>
              <button onClick={handleBatchDelete} className="flex items-center gap-1 px-3 py-1.5 border border-red-300 text-red-600 rounded-lg text-sm hover:bg-red-50"><Trash2 className="w-3.5 h-3.5" />{t('admin.ui.leads.batchDelete')}</button>
            </div>
          )}
          {(admin || hasPermission('lead:export')) && <button onClick={handleExport} className="flex items-center gap-2 px-4 py-2 border border-gray-300 rounded-lg text-sm hover:bg-gray-50"><Download className="w-4 h-4" />{t('admin.ui.leads.export')}</button>}
        </div>
      </div>

      <div className="mb-4">
        <div className="relative max-w-xl">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input value={keyword} onChange={e => { setKeyword(e.target.value); setPage(1); }} placeholder={t('admin.ui.leads.searchPlaceholder')} className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm" />
        </div>
      </div>
      <div className="flex gap-3 mb-4 flex-wrap items-center">
        <select value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setPage(1); }} className="w-40 px-3 py-2 border border-gray-300 rounded-lg text-sm">
          <option value="">{t('admin.ui.leads.allStatus')}</option>
          {STATUS_CYCLE.map(k => <option key={k} value={k}>{statusLabel(k)}</option>)}
        </select>
        <select value={nameFilter} onChange={e => { setNameFilter(e.target.value); setPage(1); }} className="w-40 px-3 py-2 border border-gray-300 rounded-lg text-sm">
          <option value="">{t('admin.ui.leads.allName')}</option>
          {(filterOptions?.names || []).map(n => <option key={n} value={n}>{n}</option>)}
        </select>
        <select value={companyFilter} onChange={e => { setCompanyFilter(e.target.value); setPage(1); }} className="w-40 px-3 py-2 border border-gray-300 rounded-lg text-sm">
          <option value="">{t('admin.ui.leads.allCompany')}</option>
          {(filterOptions?.companies || []).map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={phoneFilter} onChange={e => { setPhoneFilter(e.target.value); setPage(1); }} className="w-40 px-3 py-2 border border-gray-300 rounded-lg text-sm">
          <option value="">{t('admin.ui.leads.allPhone')}</option>
          {(filterOptions?.phones || []).map(p => <option key={p} value={p}>{p}</option>)}
        </select>
        <select value={sourcePageFilter} onChange={e => { setSourcePageFilter(e.target.value); setPage(1); }} className="w-40 px-3 py-2 border border-gray-300 rounded-lg text-sm">
          <option value="">{t('admin.ui.leads.allSourcePage')}</option>
          {(filterOptions?.sourcePages || []).map(s => <option key={s} value={s}>{sourcePageLabel(s)}</option>)}
        </select>
        <select value={ipFilter} onChange={e => { setIpFilter(e.target.value); setPage(1); }} className="w-40 px-3 py-2 border border-gray-300 rounded-lg text-sm">
          <option value="">{t('admin.ui.leads.allIp')}</option>
          {(filterOptions?.ips || []).map(ip => <option key={ip} value={ip}>{ip}</option>)}
        </select>
        <select value={locationFilter} onChange={e => { setLocationFilter(e.target.value); setPage(1); }} className="w-40 px-3 py-2 border border-gray-300 rounded-lg text-sm">
          <option value="">{t('admin.ui.leads.allLocation')}</option>
          {(filterOptions?.locations || []).map(loc => <option key={loc} value={loc}>{loc}</option>)}
        </select>
        <div className="flex items-center gap-1.5 bg-white border border-gray-300 rounded-lg px-2.5 py-2 text-sm">
          <Calendar className="w-4 h-4 text-gray-400 flex-shrink-0" />
          <span className="text-gray-500 whitespace-nowrap">{t('admin.ui.leads.fieldCreatedAt')}</span>
          <input type="date" value={startDate} onChange={e => { setStartDate(e.target.value); setPage(1); }} className="bg-transparent border-0 outline-none text-sm px-1 py-0.5" />
          <span className="text-gray-400">~</span>
          <input type="date" value={endDate} onChange={e => { setEndDate(e.target.value); setPage(1); }} className="bg-transparent border-0 outline-none text-sm px-1 py-0.5" />
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto">
        <table className="w-full min-w-[1620px] text-sm">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50">
              <th className="py-3 px-3 w-10">
                <input type="checkbox" checked={data?.records ? selectedIds.size === data.records.length && data.records.length > 0 : false} onChange={toggleSelectAll} className="rounded border-gray-300" />
              </th>
              {SORTABLE_COLS.map(col => (
                <th key={col.key} className="text-left py-3 px-3 font-medium text-gray-500 cursor-pointer select-none hover:text-black transition-colors" onClick={() => handleSort(col.key)}>
                  <div className="flex items-center gap-1">
                    {t(col.labelKey)}
                    <SortIcon col={col.key} />
                  </div>
                </th>
              ))}
              <th className="text-left py-3 px-3 font-medium text-gray-500">{t('admin.ui.leads.sourcePage')}</th>
              <th className="text-left py-3 px-3 font-medium text-gray-500">{t('admin.ui.leads.fieldIp')}</th>
              <th className="text-left py-3 px-3 font-medium text-gray-500">{t('admin.ui.leads.fieldCity')}</th>
              {salesLabels.map(label => <th key={label} className="px-3 py-3 text-left text-gray-500">{label}</th>)}
              <th className="text-center py-3 px-3 font-medium text-gray-500">{t('common.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {data?.records?.map((item) => (
              <tr key={item.id} className={`border-b border-gray-100 hover:bg-gray-50/50 ${selectedIds.has(item.id) ? 'bg-blue-50/50' : ''}`}>
                <td className="py-3 px-3">
                  <input type="checkbox" checked={selectedIds.has(item.id)} onChange={() => toggleSelect(item.id)} className="rounded border-gray-300" />
                </td>
                <td className="py-3 px-3 font-medium">{item.name || t('common.guest')}</td>
                <td className="py-3 px-3 text-gray-500 max-w-[120px] truncate">{item.company}</td>
                <td className="py-3 px-3 text-gray-500">{item.phone}</td>
                <td className="py-3 px-3">
                  <button disabled={!editable} onClick={() => {
                    const idx = STATUS_CYCLE.indexOf(item.status);
                    const next = STATUS_CYCLE[(idx + 1) % STATUS_CYCLE.length];
                    handleStatusChange(item.id, next);
                  }} className={`px-2 py-0.5 rounded text-xs cursor-pointer transition-colors ${statusColor(item.status)}`}>
                    {statusLabel(item.status)}
                  </button>
                </td>
                <td className="py-3 px-3 text-gray-500 text-xs">{item.createdAt?.slice(0, 10)}</td>
                <td className="py-3 px-3 text-gray-500 text-xs max-w-[160px] truncate" title={item.sourcePage}>{item.sourcePage ? sourcePageLabel(item.sourcePage) : '-'}</td>
                <td className="py-3 px-3 text-gray-500 text-xs font-mono">{item.ipAddress || '-'}</td>
                <td className="py-3 px-3 text-gray-500 text-xs">{locationLabel(item, t('common.unknown'))}</td>
                {salesFields(item).map((value, index) => <td key={salesLabels[index]} className="max-w-[150px] break-words p-3">{value ?? '—'}</td>)}
                <td className="py-3 px-3 text-center">
                  <div className="flex items-center justify-center gap-1">
                    <button onClick={() => openDetail(item.id)} className="p-1.5 text-gray-500 hover:text-black hover:bg-gray-100 rounded-lg transition-colors" title={t('admin.ui.leads.viewDetail')}><Eye className="w-4 h-4" /></button>
                    {admin && <button type="button" aria-label={t('admin.ui.leads.assignAction')} title={t('admin.ui.leads.assignAction')}
                      onClick={() => setAssignment(item)} className="p-1.5 text-gray-500 hover:text-black hover:bg-gray-100 rounded-lg">
                      <UserPlus className="w-4 h-4" />
                    </button>}
                    <button disabled={!editable} onClick={() => handleDelete(item.id)} className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors" title={t('common.delete')}><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                </td>
              </tr>
            ))}
            {loading && <tr><td colSpan={10 + salesLabels.length} className="py-12 text-center" role="status">{t('common.loading')}</td></tr>}
            {failed && <tr><td colSpan={10 + salesLabels.length} className="py-12 text-center">
              <div role="alert">{t('admin.ui.leads.readFailed')}
                <button type="button" onClick={() => void loadData()} className="ml-3 underline">{t('publicComp.retry')}</button>
              </div>
            </td></tr>}
            {!failed && !loading && data?.records.length === 0 && <tr><td colSpan={10 + salesLabels.length} className="py-12 text-center text-gray-400">{t('common.empty')}</td></tr>}
          </tbody>
        </table>
      </div>

      <Pagination page={page} total={data?.pages ?? 0} busy={loading} onPage={setPage} />
    </div>
  );
}
