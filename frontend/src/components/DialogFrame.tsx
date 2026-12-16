'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';

export function DialogFrame({ label, onClose, children, alert = false, description }: {
  label: string;
  onClose: () => void;
  children: ReactNode;
  alert?: boolean;
  description?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog ref={ref} role={alert ? 'alertdialog' : 'dialog'} aria-label={label} aria-describedby={description}
      aria-modal="true" className="m-auto max-h-[95dvh] max-w-[96vw] overflow-auto rounded-2xl border-0 bg-transparent p-0 text-inherit backdrop:bg-black/50"
      onCancel={event => { event.preventDefault(); event.stopPropagation(); onClose(); }}
      onKeyDown={event => {
        if (event.key !== 'Tab') return;
        const elements = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
          'button, input, textarea, select, a[href], [tabindex], [contenteditable=true]'
        )).filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length > 0);
        const first = elements[0];
        const last = elements[elements.length - 1];
        if (!first) { event.preventDefault(); return; }
        if (document.activeElement === (event.shiftKey ? first : last)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        }
      }}>
      {children}
    </dialog>
  );
}
