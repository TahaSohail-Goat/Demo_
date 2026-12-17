import { useEffect, useRef, type ReactNode } from 'react';

interface DialogProps {
  label: string;
  variant: 'panel' | 'modal';
  width: number;
  onClose: () => void;
  children: ReactNode;
}

/** A native modal dialog: focus trap, Escape and an inert background come from the browser. */
export function Dialog({ label, variant, width, onClose, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    // React's autoFocus fires while the dialog is still closed, so it has to be repeated here.
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className={`dialog dialog--${variant}`}
      style={{ width }}
      aria-label={label}
      onCancel={(event) => {
        if (event.target !== ref.current) return; // A file picker's cancel bubbles up here too.
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => {
        if (event.target === ref.current) onClose();
      }}
    >
      <div className="dialog__body">{children}</div>
    </dialog>
  );
}
