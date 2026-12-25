import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { Icon } from './icons';
import { useTranslation } from '@/utils/i18n';

/** A modal window. The browser keeps the focus inside it and gives it back on close. */
export function Dialog({ title, onClose, children, footer, className = '', role }: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  role?: 'alertdialog';
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const t = useTranslation();
  const pressedOutside = useRef(false);

  useEffect(() => {
    const element = dialog.current!;
    if (!element.open) element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      role={role}
      aria-labelledby={titleId}
      className={`ep-modal ${className}`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => event.stopPropagation()}
      // Selecting text and letting go outside must not close the window.
      onPointerDown={(event) => { pressedOutside.current = event.target === event.currentTarget; }}
      onClick={(event) => { if (pressedOutside.current && event.target === event.currentTarget) onClose(); }}
    >
      <div className="ep-modal-content">
        <header>
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="ep-close-btn" onClick={onClose} aria-label={t('support.close')}><Icon name="close" size={16} /></button>
        </header>
        <div className="ep-modal-body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </dialog>
  );
}
