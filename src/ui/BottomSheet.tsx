import { useEffect, useRef, type ReactNode, type TouchEvent } from 'react';
import '../features/today/task-sheet.css';

/**
 * A bottom sheet that closes on Escape, a tap outside, or a swipe down. Focus stays inside it
 * while open and goes back to what opened it on close.
 */
export function Sheet({
  open,
  onClose,
  labelledBy,
  children,
  className,
}: {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  children: ReactNode;
  className?: string;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const swipe = useRef<number | null>(null);
  // Kept in a ref so a new onClose on every render doesn't re-run the effect and move focus
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    // Focus the sheet itself: focusing a date field would pop open the iPhone picker
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
      if (e.key !== 'Tab' || !panel.current) return;
      const focusable = [
        ...panel.current.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input, textarea, select, [tabindex="0"]'),
      ];
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (opener?.isConnected) opener.focus();
    };
  }, [open]);
  if (!open) return null;
  const onTouchStart = (e: TouchEvent) => {
    swipe.current = panel.current && panel.current.scrollTop <= 0 ? e.touches[0].clientY : null;
  };
  const onTouchEnd = (e: TouchEvent) => {
    if (swipe.current !== null && e.changedTouches[0].clientY - swipe.current > 80) onClose();
    swipe.current = null;
  };
  return (
    <div className="task-sheet" role="presentation" onClick={onClose}>
      <div
        ref={panel}
        className={className ? `task-sheet__panel ${className}` : 'task-sheet__panel'}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        onClick={(e) => e.stopPropagation()}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        <div className="sheet__handle" aria-hidden />
        {children}
      </div>
    </div>
  );
}
