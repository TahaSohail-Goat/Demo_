import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ToastContext, type ToastTone } from './toast.ts';

interface Toast {
  key: number;
  text: string;
  tone: ToastTone;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const show = useCallback((text: string, tone: ToastTone = 'ok') => {
    setToast({ key: Date.now(), text, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.tone === 'error' ? 7000 : 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <ToastContext value={show}>
      {children}
      {toast && createPortal(<ToastMessage key={toast.key} toast={toast} />, document.body)}
    </ToastContext>
  );
}

/** A popover, because only the top layer sits above an open modal dialog. */
function ToastMessage({ toast }: { toast: Toast }) {
  return (
    <div
      ref={(el) => el?.showPopover()}
      popover="manual"
      className={`toast toast--${toast.tone}`}
      role={toast.tone === 'error' ? 'alert' : 'status'}
    >
      {toast.text}
    </div>
  );
}
