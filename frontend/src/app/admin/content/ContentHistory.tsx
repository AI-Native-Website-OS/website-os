'use client';
import { useI18n } from '@/i18n/I18nProvider';
import { useEffect, useState } from 'react';
import api from '@/lib/api';
import Modal from '@/components/Modal';
import { useAuth } from '@/hooks/useAuth';
import type { ApiResponse } from '@/types';

type Version = {id:number; created:string; payload:string};
type Snapshot = Record<string,string | number | null>;
const labels:Record<string,string> = {title:'revisions.title',slug:'revisions.slug',category_id:'revisions.category',group_name:'revisions.group',
  summary:'revisions.summary',content:'revisions.body',cover_image:'revisions.cover',cover_scale:'revisions.ratio',file_path:'revisions.path',file_name:'revisions.name',
  file_size:'revisions.size',sort_order:'revisions.sort',status:'revisions.status',is_top:'revisions.pinned',scheduled_at:'revisions.schedule',published_at:'revisions.publishedAt',
  author:'revisions.author',source:'revisions.source',require_form:'revisions.form',seo_title:'revisions.seoTitle',seo_description:'revisions.seoDesc',extra_data:'revisions.blocks'};

export default function ContentHistory({id,moduleKey,close,refresh}:{
  id:number; moduleKey:string; close:()=>void; refresh:()=>void;
}) {
  const { t } = useI18n();
  const url='/admin/content/'+encodeURIComponent(moduleKey)+'/'+id+'/versions';
  const [rows,setRows] = useState<Version[]>([]);
  const [left,setLeft] = useState(1);
  const [right,setRight] = useState(0);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [confirm,setConfirm] = useState(false);
  const {hasPermission}=useAuth();
  useEffect(()=>{
    api.get<never,ApiResponse<Version[]>>(url).then(result=>{
      if (result.code!==200 || !result.data) throw new Error();
      setRows(result.data);
      if (!result.data.length) setError(t('revisions.noVersions'));
      if (result.data.length===1) setLeft(0);
    }).catch(()=>setError(t('revisions.loadError')));
  },[url,t]);
  const a:Snapshot=JSON.parse(rows[left]?.payload || '{}');
  const b:Snapshot=JSON.parse(rows[right]?.payload || '{}');
  async function restore() {
    setBusy(true);
    try {
      const result=await api.post<never,ApiResponse<unknown>>(url+'/'+rows[left].id+'/restore?expected='+rows[0].id,{});
      if (result.code!==200) { setError(result.message || t('revisions.failed')); return; }
      close();
      refresh();
    } catch { setError(t('revisions.denied')); }
    finally {setBusy(false);}
  }
  return <Modal open onClose={close} title={t('revisions.compare')}>
    <p role="status">{error}</p>
    {rows.length>0 && <>
      <div className="grid grid-cols-2 gap-4 mb-4">
        {[left,right].map((value,i)=><label key={i} className="text-sm">{i===0?t('revisions.older'):t('revisions.newer')}
          <select className="block border rounded-lg px-2 py-2 mt-1 w-full" value={value} onChange={e=>{
            setConfirm(false); (i===0?setLeft:setRight)(Number(e.target.value));
          }}>{rows.map((v,index)=><option key={v.id} value={index}>#{v.id} · {v.created}{index===0?' '+t('revisions.current'):''}</option>)}</select>
        </label>)}
      </div>
      {Object.keys(labels).filter(key=>a[key]!==b[key]).map(key=><section key={key} className="text-sm border-t py-3">
        <h4 className="font-medium mb-2">{t(labels[key])}</h4>
        <div className="grid grid-cols-2 gap-4 whitespace-pre-wrap break-all">
          <div className="bg-amber-50 p-2">{a[key]??t('revisions.empty')}</div>
          <div className="bg-green-50 p-2">{b[key]??t('revisions.empty')}</div>
        </div>
      </section>)}
      {Object.keys(labels).every(key=>a[key]===b[key]) && <p className="py-4">{t('revisions.same')}</p>}
      {left>0 && hasPermission('core_module:update') && <div className="space-y-2 mt-4">
        {confirm && <p>{t('revisions.warning')}</p>}
        <button className="rounded-lg bg-gray-900 px-3 py-2 text-white text-sm" disabled={busy}
          onClick={()=>confirm?restore():setConfirm(true)}>{confirm?t('revisions.confirm'):t('revisions.restore')}</button>
      </div>}
    </>}
  </Modal>;
}
