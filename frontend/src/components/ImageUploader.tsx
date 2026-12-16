'use client';
import { t as buttonLabel } from '@/i18n/translate';

import { useRef, useState, useEffect } from 'react';
import { Upload, X, ImageIcon, Clock } from 'lucide-react';
import { getImageUrl } from '@/lib/utils';
import { validateImageFile, type ImageUploadRules } from '@/lib/uploadRules';
import api from '@/lib/api';
import { useI18n } from '@/i18n/I18nProvider';

interface ImageUploaderProps {
  value?: string;
  file?: File | null;
  onFileSelect?: (file: File | null) => void;
  onChange?: (url: string) => void;
  autoUpload?: boolean;
  uploadType?: string;
  subPath?: string;
  size?: 'md' | 'sm';
  objectFit?: 'cover' | 'contain';
  rules?: ImageUploadRules;
  fallbackSrc?: string;
  uploadLabel?: string;
}

export default function ImageUploader({ value, file, onFileSelect, onChange, autoUpload, uploadType, subPath, size = 'md', objectFit = 'cover', rules, fallbackSrc, uploadLabel }: ImageUploaderProps) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string>('');

  const dim = size === 'sm' ? 'h-16 w-28' : 'h-24 w-40';
  const fit = objectFit === 'contain' ? 'object-contain' : 'object-cover';

  useEffect(() => {
    if (file) {
      const url = URL.createObjectURL(file);
      setPreviewUrl(url);
      return () => URL.revokeObjectURL(url);
    }
    setPreviewUrl('');
  }, [file]);

  const performUpload = async (f: File, ut: string) => {
    setUploading(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', f);
      form.append('type', ut);
      if (subPath) form.append('subPath', subPath);
      if (rules) {
        const size = rules.exactSize;
        form.append('validate', size ? (size.height === 1080 ? 'cover' : 'image') : 'image-any');
      }
      const res: any = await api.post('/upload', form);
      if (res.code === 200) {
        onChange?.(res.data?.url || res.url);
      } else {
        setError(res?.message || t('adminComp.upload.fail'));
      }
    } catch (err: any) {
      setError(err?.message || t('adminComp.upload.fail'));
      console.error('Upload failed:', err);
    } finally {
      setUploading(false);
    }
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setError('');
    if (rules) {
      const err = await validateImageFile(f, rules);
      if (err) {
        setError(err);
        if (inputRef.current) inputRef.current.value = '';
        return;
      }
    }
    if (autoUpload && uploadType) {
      await performUpload(f, uploadType);
    } else {
      onFileSelect?.(f);
    }
    if (inputRef.current) inputRef.current.value = '';
  };

  const handleRemove = () => {
    if (file) {
      onFileSelect?.(null);
    } else {
      onChange?.('');
    }
    setPreviewUrl('');
    setError('');
  };

  const displaySrc = previewUrl || (value ? getImageUrl(value) : '');
  const showFallback = !displaySrc && !!fallbackSrc;

  return (
    <div>
      {displaySrc || showFallback ? (
        <div className="relative group inline-block">
          <img src={displaySrc || fallbackSrc} alt={t('adminComp.upload.coverPreview')} className={`${dim} ${fit} rounded-md border border-gray-200`} />
          {file && (
            <div className="absolute top-1 left-1 flex items-center gap-1 px-1.5 py-0.5 bg-amber-100 text-amber-700 text-xs rounded">
              <Clock className="w-3 h-3" />{t('adminComp.pending')}
            </div>
          )}
          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity rounded-md flex items-center justify-center gap-2">
            <button aria-label={buttonLabel('publicComp.upload')} type="button" onClick={() => inputRef.current?.click()} className="p-1 bg-white rounded-full text-gray-700 hover:text-black">
              <Upload className="w-4 h-4" />
            </button>
            {!showFallback && (
              <button aria-label={buttonLabel('publicComp.remove')} type="button" onClick={handleRemove} className="p-1 bg-white rounded-full text-gray-700 hover:text-red-600">
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className={`flex items-center justify-center gap-2 ${dim} border border-dashed border-gray-300 rounded-md text-sm text-gray-500 hover:border-gray-400 hover:text-gray-700 transition-colors`}
        >
          <ImageIcon className="w-5 h-5" /><span>{uploadLabel || t('adminComp.upload.cover')}</span>
        </button>
      )}
      <input ref={inputRef} type="file" accept="image/*" onChange={handleFile} className="hidden" />
      {error && <p className="text-xs text-red-500 mt-1">{error}</p>}
    </div>
  );
}
