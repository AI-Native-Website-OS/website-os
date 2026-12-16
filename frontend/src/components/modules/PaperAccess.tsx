'use client';

import { useEffect, useState } from 'react';
import { Download, FileText, X } from 'lucide-react';
import { useI18n } from '@/i18n/I18nProvider';
import { useAuth } from '@/hooks/useAuth';
import { DialogFrame } from '@/components/DialogFrame';
import dynamic from 'next/dynamic';
import api from '@/lib/api';
import { isValidPhone } from '@/lib/validators';
import type { ApiResponse, ContentItem } from '@/types';

const FilePreview = dynamic(() => import('@/components/FilePreview'), { ssr: false });

interface Props {
  item: ContentItem;
  nested: boolean;
  requireAuth: (callback: () => void) => void;
}

export default function PaperAccess({ item, nested, requireAuth }: Props) {
  const { user } = useAuth();
  const { t } = useI18n();
  const [pending, setPending] = useState<'preview' | 'download'>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<{ url: string; blob: Blob }>();
  const root = '/papers/' + item.id;
  const fileName = item.fileName || item.title;
  const label = (key: string) => t('publicPages.moduleDetail.' + key);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);

  const open = async (intent: 'preview' | 'download', fields?: FormData) => {
    if (busy) return;
    setBusy(true);
    setError('');
    const viewing = intent === 'preview';
    try {
      if (fields) {
        const values = Object.fromEntries(Array.from(fields, ([name, value]) => [name, String(value).trim()]));
        if (!isValidPhone(values.phone)) { setError(label('paperPhone')); return; }
        const saved = await api.post<any, ApiResponse<void>>(root, { ...values, nested, preview: viewing });
        if (saved.code !== 200) throw new Error('Registration failed');
      } else {
        const access = await api.get<any, ApiResponse<boolean>>(root);
        if (access.code !== 200 || typeof access.data !== 'boolean') throw new Error('Unavailable');
        if (!access.data) { setPending(intent); return; }
      }
      setPending(undefined);
      const blob = await api.get<any, Blob>(root + '/file', { params: { preview: viewing }, responseType: 'blob' });
      if (blob.type !== 'application/octet-stream') throw new Error('File not returned');
      if (viewing) {
        const content = /\.pdf$/i.test(fileName) ? blob.slice(0, blob.size, 'application/pdf') : blob;
        setPreview({ url: URL.createObjectURL(content), blob: content });
      } else {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      }
    } catch {
      setError(label('paperError'));
    } finally { setBusy(false); }
  };

  const fields = [
    ['name', t('publicComp.name'), user?.realName || '', 100],
    ['company', t('publicComp.company'), user?.companyName || '', 200],
    ['phone', t('publicComp.phone'), user?.phone || '', 11],
    ['jobTitle', t('adminComp.leads.salesJobTitle'), '', 100],
    ['interestArea', t('adminComp.leads.salesInterestArea'), '', 200],
  ] as const;
  return <div className="mt-8 border-t pt-6" data-paper={item.id}>
    <div className="flex flex-wrap gap-3">
      <button disabled={busy} onClick={() => requireAuth(() => open('preview'))}
        className="flex items-center gap-2 rounded-full border px-5 py-3 text-sm">
        <FileText className="h-4 w-4" />{label('onlinePreview')}</button>
      <button disabled={busy} onClick={() => requireAuth(() => open('download'))}
        className="flex items-center gap-2 rounded-full bg-black px-5 py-3 text-sm text-white">
        <Download className="h-4 w-4" />{label('downloadMaterial')}</button>
    </div>
    {error && !pending && <p role="alert" className="mt-3 text-red-700">{error}</p>}
    {pending && <DialogFrame label={label('paperTitle')} onClose={() => { if (!busy) setPending(undefined); }}>
      <form className="w-[min(28rem,92vw)] space-y-4 rounded-2xl bg-white p-6"
        onSubmit={e => { e.preventDefault(); void open(pending, new FormData(e.currentTarget)); }}>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">{label('paperTitle')}</h2>
          <button type="button" aria-label={t('publicComp.close')} disabled={busy}
            onClick={() => { setError(''); setPending(undefined); }}><X /></button>
        </div>
        <p className="text-sm text-gray-600">{item.title} · {label('paperHint')}</p>
        {fields.map(([name, title, value, length]) => <label key={name} className="block text-sm">
          {title} *
          <input name={name} type={name === 'phone' ? 'tel' : 'text'} required maxLength={length}
            defaultValue={value} className="mt-1 block w-full rounded-md border p-2" />
        </label>)}
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <button disabled={busy} className="w-full rounded-full bg-black p-3 text-white">
          {busy ? t('common.loading') : label('paperSend')}</button>
      </form>
    </DialogFrame>}
    {preview && <FilePreview fileUrl={preview.url} fileBlob={preview.blob} fileName={fileName}
      onDownload={() => open('download')} onClose={() => setPreview(undefined)} />}
  </div>;
}
