'use client';
import { useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useI18n } from '@/i18n/I18nProvider';
import api from '@/lib/api';
import aiApi from '@/lib/aiApi';
import type { ApiResponse } from '@/types';

type Draft = {sourceId:number; format:string; module:string|null; category:number|null; title:string; body:string; target?:string};
type Version = {id:number; created:string; payload:string; pending:boolean; published:boolean; mine:boolean; rejected:boolean};
type Catalog = {versions:Version[]; sources:{id:number;title:string;module:string}[];
  destinations:{module:string;label:string;category?:number|null;name?:string|null}[]};
const empty:Draft = {sourceId:0,format:'article',module:null,category:null,title:'',body:''};
const endpoint='/admin/editorial';
const field='rounded-lg border px-3 py-2 bg-white max-w-full';
const button='rounded-lg border px-3 py-2 bg-white hover:bg-gray-100 disabled:opacity-50';

export default function Editorial() {
  const {hasPermission}=useAuth();
  const {t}=useI18n();
  const label=(key:string)=>t('editorial.'+key);
  const edit=hasPermission('content:generate'), review=hasPermission('content:review');
  const [data,setData]=useState<Catalog>({versions:[],sources:[],destinations:[]});
  const [draft,setDraft]=useState<Draft>(empty);
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  if (!edit && !review) return null;
  async function run(task:()=>Promise<void>) {
    setBusy(true); setStatus('');
    try { await task(); } catch { setStatus('failed'); } finally { setBusy(false); }
  }
  async function read() {
    const response=await api.get<unknown,ApiResponse<Catalog>>(endpoint);
    if (response.code!==200) throw Error();
    setData(response.data);
  }
  async function save(path:string, value?:Draft) {
    const response=await api.post<unknown,ApiResponse<number>>(endpoint+path,value || {});
    if (response.code!==200) throw Error();
    if (value) setDraft(empty);
    await read(); setStatus('saved');
  }
  const dest=data.destinations.findIndex(d=>d.module===draft.module && (d.category??null)===(draft.category??null));
  return <details data-editorial="" className="mb-5 rounded-xl border p-4 text-sm" onToggle={event=>{
    if (event.currentTarget.open) void run(read);
  }}>
    <summary className="font-semibold cursor-pointer">{label('open')}</summary>
    <p className="my-3 text-gray-600">{label('review')}</p>
    <fieldset disabled={busy} className="space-y-3 min-w-0">
      {edit && <form className="grid gap-3" onSubmit={event=>{event.preventDefault(); void run(()=>save('',draft));}}>
        <div className="flex gap-2 flex-wrap">
          <select aria-label={label('source')} required value={draft.sourceId||''} className={field}
            onChange={e=>setDraft({...draft,sourceId:Number(e.target.value)})}>
            <option value="">{label('source')}</option>
            {data.sources.map(s=><option key={s.id} value={s.id}>{s.title} · {s.module}</option>)}
          </select>
          <select aria-label={label('open')} disabled={!!draft.target} value={draft.format} className={field}
            onChange={e=>setDraft({...draft,format:e.target.value})}>
            {['article','faq','case','outline','analysis'].map(k=><option key={k} value={k}>{label(k)}</option>)}
          </select>
          {draft.format!=='faq' && <select aria-label={label('dest')} required className={field}
            value={dest<0?'':dest} onChange={e=>{
              const d=data.destinations[Number(e.target.value)];
              setDraft({...draft,module:d?.module||null,category:d?.category||null});
            }}>
            <option disabled value="">{label('dest')}</option>
            {data.destinations.map((d,i)=><option key={i} value={i} disabled={!!draft.target && draft.module!==d.module}>
              {d.label} {d.name}</option>)}
          </select>}
          <button type="button" className={button} disabled={!draft.sourceId} onClick={()=>run(async()=>{
            const result=await aiApi.post<unknown,{title:string;body:string}>('/editorial/'+draft.sourceId+'/'+draft.format,{});
            setDraft({...draft,title:result.title,body:result.body});
          })}>{label('generate')}</button>
        </div>
        <input className={field} required maxLength={200} placeholder={label('title')} aria-label={label('title')}
          value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/>
        <textarea className={field} rows={6} required maxLength={16000} value={draft.body}
          aria-label={label('body')} placeholder={label('body')} onChange={e=>setDraft({...draft,body:e.target.value})}/>
        <div className="flex gap-2">
          <button type="submit" className="rounded-lg bg-black text-white px-4 py-2">{label('save')}</button>
          <button type="button" className={button} onClick={()=>setDraft(empty)}>{label('new')}</button>
        </div>
      </form>}
      <div role="status">{status && label(status)} {status==='failed' && <button onClick={()=>run(read)}>{label('retry')}</button>}</div>
      {data.versions.map(v=>{
        const row:Draft=JSON.parse(v.payload);
        const action=(kind:string)=>run(()=>save('/'+v.id+'/'+kind));
        const dest=data.destinations.find(d=>d.module===row.module && (d.category??null)===(row.category??null));
        return <details key={v.id} className="border-t pt-3">
          <summary className="cursor-pointer break-words">#{v.id} · {label(v.published?'published':v.pending?'pending':v.rejected?'rejected':'expired')} · {row.title} · {v.created}</summary>
          <p className="mt-3">{label(row.format)} · {dest?.label} {dest?.name} · #{row.sourceId} {data.sources.find(s=>s.id===row.sourceId)?.title}</p>
          <p className="whitespace-pre-wrap break-words my-3">{row.body}</p>
          <div className="flex flex-wrap gap-2">
            {edit && <button className={button} onClick={()=>setDraft(row)}>{label('revise')}</button>}
            {review && v.pending && !v.mine && <>
              <button className={button} onClick={()=>action('publish')}>{label('publish')}</button>
              <button className={button} onClick={()=>action('reject')}>{label('reject')}</button>
            </>}
            {review && v.published && <button className={button} onClick={()=>action('restore')}>{label('restore')}</button>}
          </div>
        </details>;
      })}
    </fieldset>
  </details>;
}
