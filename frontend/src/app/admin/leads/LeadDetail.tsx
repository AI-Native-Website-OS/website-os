'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { DialogFrame } from '@/components/DialogFrame';
import { useI18n } from '@/i18n/I18nProvider';
import { useAuth } from '@/hooks/useAuth';
import { adminApi } from '@/lib/adminApi';
import { locationLabel } from '@/lib/location';
import { urlToDisplayTitle } from '@/lib/pageDisplay';
import type { Lead } from '@/types';
import FollowUp from './FollowUp';

const STATUS_MAP: Record<string, { labelKey: string; color: string }> = {
  new: { labelKey: 'admin.ui.leads.status.new', color: 'bg-blue-100 text-blue-700' },
  contacted: { labelKey: 'admin.ui.leads.status.contacted', color: 'bg-yellow-100 text-yellow-700' },
  qualified: { labelKey: 'admin.ui.leads.status.qualified', color: 'bg-green-100 text-green-700' },
  quoted: { labelKey: 'admin.ui.leads.status.quoted', color: 'bg-purple-100 text-purple-700' },
  closed: { labelKey: 'admin.ui.leads.status.closed', color: 'bg-emerald-100 text-emerald-700' },
  invalid: { labelKey: 'admin.ui.leads.status.invalid', color: 'bg-gray-100 text-gray-500' },
};

export function useLeadFields() {
  const { t } = useI18n();
  const statusLabel = (k?: string) => (k && STATUS_MAP[k] ? t(STATUS_MAP[k].labelKey) : (k || ''));
  const statusColor = (k?: string) => (k && STATUS_MAP[k] ? STATUS_MAP[k].color : 'bg-gray-100 text-gray-500');
  const salesFields = (lead: Lead) => {
    const level = lead.grade === '高' ? 'High' : lead.grade === '中' ? 'Medium' : lead.grade === '低' ? 'Low' : '';
    const action = lead.actionType === 'consultation' ? t('adminComp.leads.salesConsultation') :
      lead.actionType === 'download' ? t('adminComp.leads.salesDownload') : lead.actionType;
    return [lead.jobTitle, lead.interestArea, lead.source, action, lead.resourceTitle,
      level ? String(lead.score) + ' · ' + t('adminComp.leads.sales' + level) : undefined, lead.assignedTo];
  };
  const salesLabels = ['JobTitle','InterestArea','Channel','Action','ResourceTitle','Grade','Owner']
    .map(key => t('adminComp.leads.sales' + key));
  const sourcePageLabel = (url?: string | null) => urlToDisplayTitle(url, t('admin.ui.dashboard.pageType.home'));
  return { statusLabel, statusColor, salesFields, salesLabels, sourcePageLabel };
}

const LeadDetailContext = createContext<((id: number) => void) | null>(null);

export function useLeadDetail() {
  const open = useContext(LeadDetailContext);
  if (!open) throw new Error('LeadDetailProvider is missing');
  return open;
}

export function LeadDetailProvider({ children, readable }: { children: ReactNode; readable: boolean }) {
  const [id, setId] = useState<number | null>(null);
  const open = useCallback((value: number) => {
    if (readable && Number.isSafeInteger(value) && value > 0) setId(value);
  }, [readable]);
  useEffect(() => { if (!readable) setId(null); }, [readable]);
  return (
    <LeadDetailContext.Provider value={open}>
      <div className="min-h-screen bg-[#fafafa]">{children}</div>
      {readable && id !== null && <LeadDetailDialog key={id} id={id} onClose={() => setId(null)} />}
    </LeadDetailContext.Provider>
  );
}

const ViewField = ({ label, value }: { label: string; value?: string | number | null }) => (
  <div className="p-3 bg-gray-50 rounded-xl">
    <span className="block text-xs text-gray-500 mb-1">{label}</span>
    <span className="font-medium text-gray-900 text-sm break-all">{value ?? '-'}</span>
  </div>
);

function LeadDetailDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const { t } = useI18n();
  const { user, hasPermission } = useAuth();
  const admin = user?.role === 'SUPER_ADMIN';
  const editable = admin || hasPermission('lead:update');
  const { statusLabel, statusColor, salesFields, salesLabels, sourcePageLabel } = useLeadFields();
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    setFailed(false);
    adminApi.leads.get(id).then(result => {
      if (!active) return;
      if (result.code !== 200 || result.data?.id !== id) throw new Error('Lead unavailable');
      setSelectedLead(result.data);
    }).catch(() => { if (active) { setSelectedLead(null); setFailed(true); } });
    return () => { active = false; };
  }, [id, attempt]);

  return (
    <DialogFrame label={t('admin.ui.leads.detailTitle')} onClose={onClose}>
      <div className="w-[min(92vw,48rem)] bg-white rounded-2xl max-h-[90vh] overflow-y-auto">
        <div className="sticky top-0 bg-white border-b border-gray-100 px-8 py-4 flex items-center justify-between z-10">
          <div className="flex items-center gap-3">
            <h3 className="text-xl font-semibold text-black">{t('admin.ui.leads.detailTitle')}</h3>
            {selectedLead && (
              <span className={`px-2 py-0.5 rounded text-xs font-medium ${statusColor(selectedLead.status)}`}>
                {statusLabel(selectedLead.status)}
              </span>
            )}
          </div>
          <button type="button" aria-label={t('publicComp.close')} onClick={onClose}
            className="p-1.5 hover:bg-gray-100 rounded-full transition-colors"><X className="w-5 h-5 text-gray-500" /></button>
        </div>
        {failed ? (
          <p role="alert" className="p-8 text-red-700">
            {t('admin.ui.leads.readFailed')}
            <button type="button" className="ml-3 underline" onClick={() => retry(n => n + 1)}>{t('publicComp.retry')}</button>
          </p>
        ) : !selectedLead ? <p className="p-8" role="status">{t('common.loading')}</p> : (
          <div className="p-8">
            <div className="grid grid-cols-3 gap-3">
              <ViewField label={t('admin.ui.leads.fieldName')} value={selectedLead.name} />
              <ViewField label={t('admin.ui.leads.fieldCompany')} value={selectedLead.company} />
              <ViewField label={t('admin.ui.leads.fieldPhone')} value={selectedLead.phone} />
              <ViewField label={t('admin.ui.leads.colStatus')} value={statusLabel(selectedLead.status)} />
              <ViewField label={t('admin.ui.leads.fieldCreatedAt')} value={selectedLead.createdAt?.slice(0, 16)} />
              <ViewField label={t('admin.ui.leads.fieldSourcePage')} value={selectedLead.sourcePage ? sourcePageLabel(selectedLead.sourcePage) : undefined} />
              {salesFields(selectedLead).map((value,index) =>
                <ViewField key={salesLabels[index]} label={salesLabels[index]} value={value} />)}
              <ViewField label={t('admin.ui.leads.fieldIp')} value={selectedLead.ipAddress} />
              <ViewField label={t('admin.ui.leads.fieldCity')} value={locationLabel(selectedLead, t('common.unknown'))} />
              <div className="col-span-3">
                <ViewField label={t('admin.ui.leads.fieldRequirement')} value={selectedLead.requirement} />
              </div>
              <div className="col-span-3">
                <ViewField label={t('admin.ui.leads.fieldFollowUpNote')} value={selectedLead.followUpNote} />
              </div>
            </div>
            <FollowUp key={selectedLead.id} id={selectedLead.id} editable={editable} onSaved={() => retry(n => n + 1)} />
          </div>
        )}
      </div>
    </DialogFrame>
  );
}
