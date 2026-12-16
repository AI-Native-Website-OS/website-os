import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { DialogFrame } from '@/components/DialogFrame';
import { useI18n } from '@/i18n/I18nProvider';
import { adminApi } from '@/lib/adminApi';
import { operationToast, showToast } from '@/lib/toast';
import type { Lead } from '@/types';

export default function AssignLead({ lead, onClose }: { lead: Lead; onClose: () => void }) {
  const { t } = useI18n();
  const [rejected, setRejected] = useState(false);
  const [sales, setSales] = useState<{ id: number; name: string }[]>([]);
  const [owner, setOwner] = useState(String(lead.assignedTo ?? ''));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let current = true;
    adminApi.leads.assignees().then(res => {
      if (res.code !== 200 || !Array.isArray(res.data)) throw new Error('Assignees unavailable');
      if (current) setSales(res.data);
    }).catch(() => { if (current) showToast(t('admin.ui.leads.assignFail'), 'error'); });
    return () => { current = false; };
  }, [t]);

  const assign = async () => {
    if (saving || !owner) return;
    setSaving(true);
    setRejected(false);
    try {
      const result = await adminApi.leads.assign(lead.id, Number(owner));
      if (result.code !== 200) throw new Error('Assignment rejected');
      onClose();
      window.dispatchEvent(new CustomEvent('leads-changed', { detail: 'assigned' }));
      requestAnimationFrame(() => operationToast(t('adminComp.leads.saved'), 'success'));
    } catch {
      setRejected(true);
      operationToast(t('adminComp.leads.rejected'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const close = () => { if (!saving) onClose(); };
  return (
    <DialogFrame label={t('admin.ui.leads.assignAction')} onClose={close}>
      <div className="w-[min(92vw,30rem)] bg-white rounded-2xl p-6">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-lg font-semibold break-all">{t('admin.ui.leads.assignAction')} · {lead.name || t('common.guest')}</h3>
          <button type="button" aria-label={t('publicComp.close')} disabled={saving} onClick={close}><X className="w-5 h-5" /></button>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <label htmlFor="sales-owner">{t('admin.ui.leads.salesOwner')}</label>
          <select id="sales-owner" className="rounded-lg border p-2" value={owner}
            onChange={event => setOwner(event.target.value)}>
            <option value="">{t(lead.assignedTo ? 'admin.ui.leads.chooseSales' : 'admin.ui.leads.noOwner')}</option>
            {sales.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
          </select>
          <button className="rounded-lg bg-black px-4 py-2 text-white disabled:opacity-50"
            disabled={saving || !owner || Number(owner) === lead.assignedTo}
            onClick={assign}>{t('admin.ui.leads.assignAction')}</button>
          <span className="text-sm text-slate-600">{t('admin.ui.leads.assignHint')}</span>
        </div>
        {rejected && <p role="alert" className="mt-3 text-red-700">{t('adminComp.leads.rejected')}</p>}
      </div>
    </DialogFrame>
  );
}
