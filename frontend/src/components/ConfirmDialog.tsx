'use client';
import { DialogFrame } from './DialogFrame';
import { useId, useState, useCallback } from 'react';
import { useI18n } from '@/i18n/I18nProvider';

interface ConfirmOptions {
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
}

export function useConfirm() {
  const description = useId();
  const { t } = useI18n();
  const [dialog, setDialog] = useState<(ConfirmOptions & { resolve: (value: boolean) => void }) | null>(null);

  const confirm = useCallback((message: string, title?: string) => {
    return new Promise<boolean>((resolve) => {
      setDialog({ message, title, resolve });
    });
  }, []);

  const handleConfirm = useCallback(() => {
    dialog?.resolve(true);
    setDialog(null);
  }, [dialog]);

  const handleCancel = useCallback(() => {
    dialog?.resolve(false);
    setDialog(null);
  }, [dialog]);

  const ConfirmDialog = dialog ? (
    <DialogFrame alert label={dialog.title || t('publicComp.confirmTitle')} description={description} onClose={handleCancel}>
      <div className="bg-white rounded-xl shadow-xl p-6 w-[min(24rem,90vw)]">
        <h3 className="text-lg font-semibold text-gray-900 mb-2">{dialog.title || t('publicComp.confirmTitle')}</h3>
        <p id={description} className="text-sm text-gray-600 mb-6">{dialog.message}</p>
        <div className="flex gap-3 justify-end">
          <button type="button" onClick={handleCancel} className="px-4 py-2 border border-gray-300 rounded-lg text-sm hover:bg-gray-50">{dialog.cancelText || t('publicComp.cancel')}</button>
          <button type="button" onClick={handleConfirm} className="px-4 py-2 bg-black text-white rounded-lg text-sm hover:bg-gray-800">{dialog.confirmText || t('publicComp.confirm')}</button>
        </div>
      </div>
    </DialogFrame>
  ) : null;

  return { confirm, ConfirmDialog };
}
