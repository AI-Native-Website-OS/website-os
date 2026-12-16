import { useEffect, useState } from 'react';
import { useI18n } from '@/i18n/I18nProvider';
import { adminApi } from '@/lib/adminApi';
import { operationToast } from '@/lib/toast';
import type { LeadActivity } from '@/types';

export default function FollowUp({ id, editable, onSaved }: { id: number; editable: boolean; onSaved: () => void }) {
  const { t } = useI18n();
  const [entries, setEntries] = useState<LeadActivity[]>();
  const [note, setNote] = useState('');
  const [failed, setFailed] = useState(false);
  const [rejected, setRejected] = useState(false);
  const [saving, setSaving] = useState(false);
  const [attempt, refresh] = useState(0);
  useEffect(() => {
    let current = true;
    setFailed(false);
    setEntries(undefined);
    adminApi.leads.activities(id).then(result => {
      if (result.code !== 200 || !Array.isArray(result.data)) throw new Error('History unavailable');
      if (current) setEntries(result.data);
    }).catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [id, attempt]);

  const save = async () => {
    if (saving || !note.trim()) return;
    setSaving(true);
    setRejected(false);
    try {
      const res = await adminApi.leads.addActivity(id, note.trim());
      if (res.code !== 200) throw new Error('Action rejected');
      setNote('');
      refresh(n => n + 1);
      onSaved();
      window.dispatchEvent(new CustomEvent('leads-changed', { detail: 'followed' }));
      operationToast(t('adminComp.leads.saved'), 'success');
    } catch {
      setRejected(true);
      operationToast(t('adminComp.leads.rejected'), 'error');
    } finally { setSaving(false); }
  };
  return <section className="mt-5 border-t pt-4">
    <h4 className="mb-3 font-semibold">{t('adminComp.leads.salesActivities')}</h4>
    {editable && <div>
      <textarea aria-label={t('adminComp.leads.salesAddNote')} value={note} maxLength={2000}
        disabled={saving} className="w-full rounded-lg border p-3" onChange={e => setNote(e.target.value)} />
      <button disabled={!note.trim() || saving} onClick={save}
        className="rounded-lg bg-black px-4 py-2 text-white disabled:opacity-50">{t('adminComp.leads.salesAddNote')}</button>
      {rejected && <p role="alert">{t('adminComp.leads.rejected')}</p>}
    </div>}
    {failed && <p role="alert">{t('admin.ui.leads.readFailed')}
      <button onClick={() => refresh(n => n + 1)} className="ml-3 underline">{t('publicComp.retry')}</button>
    </p>}
    {!failed && !entries && <p aria-busy="true">{t('common.loading')}</p>}
    {entries?.length === 0 && <p className="mt-4 text-sm">{t('adminComp.leads.salesEmpty')}</p>}
    <ol>{entries?.map(entry => <li className="mt-4 border-t pt-3" key={entry.id}>
      <div className="text-xs text-gray-600">{entry.createdAt?.replace('T',' ').slice(0,19)}
        {' · '}{t('adminComp.leads.salesOperator')} {entry.operatorId || '—'}</div>
      <p className="mt-1 whitespace-pre-wrap break-words text-sm">{entry.content}</p>
    </li>)}</ol>
  </section>;
}
