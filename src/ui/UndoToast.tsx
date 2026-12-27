import { useEffect, useRef, useState } from 'react';
import { RULES } from '../domain/kinds';
import './undo-toast.css';

/**
 * "Skipped <task>. Undo" or "<task> is off your list  Undo": about 6 seconds, held while it has
 * focus or a finger on it. Screen readers announce it (role status); Undo is a real button.
 */
export function UndoToast({
  text,
  onUndo,
  onDone,
  aboveButton,
}: {
  text: string;
  onUndo: () => void;
  onDone: () => void;
  /** Plan: sit above the main button */
  aboveButton?: boolean;
}) {
  const done = useRef(onDone);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    if (held) return;
    const id = window.setTimeout(() => done.current(), RULES.undoMs);
    return () => window.clearTimeout(id);
  }, [text, held]);
  return (
    <div
      className={aboveButton ? 'undo-toast undo-toast--above-button' : 'undo-toast'}
      role="status"
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
    >
      <span>{text}</span>
      <button
        type="button"
        onClick={() => {
          onUndo();
          onDone();
        }}
      >
        Undo
      </button>
    </div>
  );
}
