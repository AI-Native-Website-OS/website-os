'use client';
import { useI18n } from '@/i18n/I18nProvider';

import { useCallback, useEffect, useState } from 'react';
import api from '@/lib/api';
import type { ApiResponse } from '@/types';

interface Fact {
  id?: number;
  revision?: number;
  category: string;
  title: string;
  body: string;
  source: string;
  updated?: string;
  published?: boolean;
}

const categories = ['公司事实', '产品矩阵', '应用场景', '联系方式'];
const blank: Fact = { category: categories[0], title: '', body: '', source: '' };
const endpoint = '/admin/ai-facts';
const input = 'block w-full rounded-lg border border-gray-300 px-3 py-2 mt-1';
const action = 'rounded-lg border px-3 py-2 hover:bg-gray-50 disabled:opacity-50';

export default function FactPanel({ edit, review }: { edit: boolean; review: boolean }) {
  const { t } = useI18n();
  function categoryLabel(value: string) {
    const key = ['revisions.company','revisions.products','revisions.scenarios','revisions.contact'][categories.indexOf(value)];
    return key ? t(key) : value;
  }
  const [items, setItems] = useState<Fact[]>([]);
  const [draft, setDraft] = useState<Fact>(blank);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const result = await api.get<never, ApiResponse<Fact[]>>(endpoint);
      if (result.code !== 200) throw new Error();
      setItems(result.data || []);
    } catch {
      setNotice(t('revisions.readFail'));
    }
  }, [t]);
  useEffect(() => { void load(); }, [load]);

  async function submit(item: Fact, operation?: 'publish' | 'withdraw') {
    if (busy) return;
    setBusy(true);
    try {
      const result = await api.post<never, ApiResponse<unknown>>(
        operation ? endpoint + '/' + item.id + '/' + operation : endpoint,
        operation ? { revision: item.revision } : item
      );
      if (result.code !== 200) {
        setNotice(result.message || t('revisions.failedAction'));
        return;
      }
      if (!operation || draft.id === item.id) setDraft(blank);
      setNotice(operation ? (operation === 'publish' ? t('revisions.approved') : t('revisions.withdrawn')) : t('revisions.saved'));
      await load();
    } catch {
      setNotice(t('revisions.retry'));
    } finally {
      setBusy(false);
    }
  }

  return <section className="space-y-5 max-w-4xl text-sm">
    <div className="flex items-center gap-5"><h2 className="font-semibold text-lg">{t('revisions.publicFacts')}</h2>
      <a href="/api/ai-facts/page" target="_blank" rel="noreferrer" className="underline">{t('revisions.open')}</a>
      <button className={action} onClick={load}>{t('revisions.refresh')}</button></div>
    {edit && <form className="grid gap-4 bg-white border rounded-xl p-5"
      onSubmit={e => { e.preventDefault(); void submit(draft); }}>
      <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
        <label>{t('revisions.category')}<select className={input} value={draft.category} onChange={e => setDraft({...draft, category:e.target.value})}>
          {categories.map(c => <option key={c} value={c}>{categoryLabel(c)}</option>)}</select></label>
        <label>{t('revisions.factTitle')}<input required maxLength={120} className={input} value={draft.title}
          onChange={e => setDraft({...draft, title:e.target.value})} /></label>
      </div>
      <label>{t('revisions.factBody')}<textarea className={input} required rows={3} maxLength={3000} value={draft.body}
        onChange={e => setDraft({...draft, body:e.target.value})} /></label>
      <label>{t('revisions.factSource')}<input className={input} type="url" required maxLength={1024} value={draft.source}
        onChange={e => setDraft({...draft, source:e.target.value})} /></label>
      <p className="text-gray-600">{t('revisions.intro')}</p>
      <div className="flex gap-3"><button disabled={busy} className="px-4 py-2 bg-gray-900 rounded-lg text-white">{t('revisions.saveDraft')}</button>
        {draft.id && <button type="button" className={action} onClick={() => setDraft(blank)}>{t('revisions.cancel')}</button>}</div>
    </form>}
    <p role="status">{notice}</p>
    {items.map(item => <article key={item.id} className="rounded-xl border p-5 bg-white space-y-3 break-words">
      <p className="text-gray-600">{categoryLabel(item.category)} · {item.published ? t('revisions.published') : t('revisions.review')} · {item.updated} {t('revisions.zone')}</p>
      <h3 className="font-semibold text-base">{item.title}</h3>
      <p className="whitespace-pre-line">{item.body}</p>
      <a href={item.source} className="block underline" rel="noreferrer" target="_blank">{item.source}</a>
      <div className="flex gap-3 items-center">
        {edit && <button className={action} onClick={() => setDraft(item)}>{t('revisions.edit')}</button>}
        {review && !item.published && <button className={action} disabled={busy} onClick={() => submit(item,'publish')}>{t('revisions.approve')}</button>}
        {review && item.published && <button className={action} disabled={busy} onClick={() => submit(item,'withdraw')}>{t('revisions.withdraw')}</button>}
      </div>
    </article>)}
  </section>;
}
