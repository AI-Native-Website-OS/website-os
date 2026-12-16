'use client';
import { useI18n } from '@/i18n/I18nProvider';
import { pageNumbers } from '@/lib/pageNumbers';

type Props = { page:number; total:number; busy:boolean; onPage:(page:number)=>void };

export default function Pagination({page, total, busy, onPage}:Props) {
  const {t}=useI18n();
  const pages=pageNumbers(page,total);
  if (!pages.length) return null;
  return <nav aria-label={t('common.pagination')} aria-busy={busy} data-pagination=""
    className="flex flex-wrap items-center justify-center gap-2 mt-4">
    {pages.map((n,i)=><span key={n}>
      {i>0 && n>pages[i-1]+1 && <span aria-hidden className="mr-2">…</span>}
      <button type="button" disabled={busy || n===page} aria-current={n===page?'page':undefined}
        onClick={()=>onPage(n)} className={n===page ? 'rounded bg-black px-3 py-2 text-sm text-white'
          : 'rounded border border-gray-300 px-3 py-2 text-sm hover:bg-gray-50 disabled:opacity-50'}>{n}</button>
    </span>)}
  </nav>;
}
