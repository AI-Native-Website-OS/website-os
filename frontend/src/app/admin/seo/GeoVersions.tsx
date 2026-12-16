'use client';
import { useI18n } from '@/i18n/I18nProvider';
import { useCallback, useEffect, useState } from 'react';
import api from '@/lib/api';
import { adminApi, type GeoFiles } from '@/lib/adminApi';
import GeoFileEditor from './GeoFileEditor';
import type { ApiResponse, SeoConfig } from '@/types';

type Entry = {question:string; answer:string};
type Page = {config:SeoConfig; faqs:Entry[]};
type Version = {id:number; target:string; published:boolean; rejected:boolean; pending:boolean; created:string; payload:string};
const endpoint = '/admin/seo/versions';
const style = 'rounded-lg border px-3 py-2 hover:bg-gray-50 disabled:opacity-50';

export default function GeoVersions({edit,review,onPublish,onEdit}:{
  edit:boolean; review:boolean; onPublish:()=>void; onEdit:(config:SeoConfig,entries:Entry[])=>void;
}) {
  const { t } = useI18n();
  const [versions,setVersions] = useState<Version[]>([]);
  const [files,setFiles] = useState<GeoFiles | null>(null);
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  const [search,setSearch] = useState('');
  const load = useCallback(async () => {
    try {
      if (edit || review) {
        const result = await api.get<never,ApiResponse<Version[]>>(endpoint);
        if (result.code!==200) throw new Error(result.message);
        setVersions(result.data || []);
      }
      const data = (await adminApi.seo.geoFiles()).data;
      if (!data?.versions) throw new Error();
      setFiles(data);
    } catch { setMessage(t('revisions.reload')); }
  },[edit,review,t]);
  useEffect(()=>{void load();},[load]);
  async function run(id:number,action:'publish'|'restore'|'reject') {
    setBusy(true);
    try {
      const res = await api.post<never,ApiResponse<unknown>>(endpoint+'/'+id+'/'+action,{});
      if (res.code !== 200) { setMessage(res.message || t('revisions.failedAction')); return; }
      setMessage(action==='publish'?t('revisions.released'):action==='reject'?t('revisions.rejectedMsg'):t('revisions.rollbackMsg'));
      await load();
      onPublish();
    } catch { setMessage(t('revisions.retryAction')); }
    finally { setBusy(false); }
  }
  return <section className="space-y-4 text-sm">
    <div className="flex items-center gap-4 flex-wrap">
      <h2 className="font-semibold text-lg">{t('revisions.reviews')}</h2>
      <input className="rounded-lg border px-3 py-2" aria-label={t('revisions.search')} placeholder={t('revisions.placeholder')} value={search} onChange={e=>setSearch(e.target.value)} />
      <button className={style} onClick={load}>{t('revisions.refreshVersions')}</button>
      <p role="status">{message}</p>
    </div>
    <p className="text-gray-600">{t('revisions.syncHelp')}</p>
    <div className="max-h-[56vh] overflow-auto divide-y rounded-xl border bg-white">
      {versions.filter(v=>v.payload.includes(search)).map(v=>{
        const {config:c,faqs}:Page=JSON.parse(v.payload);
        return <details key={v.id} className="p-4 break-words">
          <summary className="cursor-pointer">#{v.id} · {v.published?t('revisions.release'):v.rejected?t('revisions.rejected'):v.pending?t('revisions.review'):t('revisions.expired')} · {c.title} · {v.created}</summary>
          <dl className="grid grid-cols-[7rem_1fr] gap-2 mt-4">
            {Object.entries({[t('revisions.canonical')]:c.canonicalUrl,[t('revisions.description')]:c.description,[t('revisions.keywords')]:c.keywords,[t('revisions.geo')]:c.geoSummary,
              [t('revisions.ogTitle')]:c.ogTitle,[t('revisions.ogDescription')]:c.ogDescription,[t('revisions.ogImage')]:c.ogImage,[t('revisions.ogType')]:c.ogType,Robots:c.robots,
              [t('revisions.enabled')]:c.enabled===0?t('revisions.no'):t('revisions.yes'),[t('revisions.group')]:c.geoOptional?t('revisions.optional'):t('revisions.primary')}).map(([key,value])=>
                <div key={key} className="contents"><dt className="text-gray-500">{key}</dt><dd className="min-w-0">{value || '—'}</dd></div>)}
          </dl>
          {faqs.map((row,i)=><p key={i}>{row.question} · {row.answer}</p>)}
          <div className="flex gap-3 mt-3 items-center">
            {edit && v.published && <button disabled={busy} className={style} onClick={()=>run(v.id,'restore')}>{t('revisions.rollback')}</button>}
            {edit && v.rejected && <button className={style} onClick={()=>onEdit(c,faqs)}>{t('revisions.revise')}</button>}
            {!v.published && v.pending && <>
              {review && <button disabled={busy} className={style} onClick={()=>run(v.id,'reject')}>{t('revisions.reject')}</button>}
              {edit && <button className={style} onClick={()=>onEdit(c,faqs)}>{t('revisions.amend')}</button>}
              {review && <button disabled={busy} className={style} onClick={()=>run(v.id,'publish')}>{t('revisions.approve')}</button>}
            </>}
          </div>
        </details>;
      })}
    </div>
    {files && <GeoFileEditor files={files} canPublish={edit && review} busy={busy} onPublished={setFiles} />}
  </section>;
}
