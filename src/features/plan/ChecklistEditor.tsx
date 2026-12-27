import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Icon } from '../../ui';

export interface DraftItem {
  id: string;
  text: string;
  addedOn?: string | null;
}

/**
 * The checklist inside a deep cleaning task (Figma 67:2): drag handle, item, pencil; "+ Add item".
 * Reordering also works without dragging: the handle moves with the arrow keys, and the pencil
 * opens Move up / Move down / Remove.
 */
export function ChecklistEditor({ items, onChange }: { items: DraftItem[]; onChange: (items: DraftItem[]) => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [announce, setAnnounce] = useState('');
  const list = useRef<HTMLUListElement>(null);
  const drag = useRef<{ id: string; pointer: number } | null>(null);

  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return;
    const next = [...items];
    const [it] = next.splice(from, 1);
    next.splice(to, 0, it);
    onChange(next);
    setAnnounce(`${it.text || 'Item'} moved to ${to + 1} of ${items.length}`);
  };
  const update = (id: string, text: string) => onChange(items.map((i) => (i.id === id ? { ...i, text } : i)));
  const remove = (id: string) => {
    onChange(items.filter((i) => i.id !== id));
    setEditing(null);
  };
  const add = () => {
    const id = crypto.randomUUID();
    onChange([...items, { id, text: '' }]);
    setEditing(id);
  };
  const finish = (id: string) => {
    const it = items.find((i) => i.id === id);
    if (it && !it.text.trim()) remove(id);
    else setEditing(null);
  };

  const onHandleKey = (e: KeyboardEvent, index: number) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const to = index + (e.key === 'ArrowUp' ? -1 : 1);
      move(index, to);
      requestAnimationFrame(() => (list.current?.querySelectorAll<HTMLElement>('.checklist-edit__handle')[to])?.focus());
    }
  };
  const onPointerDown = (e: PointerEvent, id: string) => {
    drag.current = { id, pointer: e.pointerId };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!drag.current || !list.current) return;
    const rows = [...list.current.querySelectorAll<HTMLElement>('.checklist-edit__row')];
    const from = items.findIndex((i) => i.id === drag.current!.id);
    let to = rows.findIndex((r) => {
      const b = r.getBoundingClientRect();
      return e.clientY < b.top + b.height / 2;
    });
    if (to === -1) to = rows.length - 1;
    else if (to > from) to -= 1;
    if (to !== from) move(from, to);
  };
  const onPointerUp = () => {
    drag.current = null;
  };

  return (
    <div className="field checklist-field">
      <span className="field__label" id="checklist-label">
        Checklist
      </span>
      {items.length > 0 && (
        <ul className="checklist-edit" ref={list} aria-labelledby="checklist-label">
          {items.map((it, index) =>
            editing === it.id ? (
              <li key={it.id} className="checklist-edit__row checklist-edit__row--editing">
                <input
                  className="text-input"
                  value={it.text}
                  aria-label={`Checklist item ${index + 1}`}
                  placeholder="What to do"
                  autoFocus
                  enterKeyHint="done"
                  onChange={(e) => update(it.id, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      finish(it.id);
                    }
                  }}
                />
                <div className="checklist-edit__tools">
                  <button type="button" onClick={() => move(index, index - 1)} disabled={index === 0}>
                    Move up
                  </button>
                  <button type="button" onClick={() => move(index, index + 1)} disabled={index === items.length - 1}>
                    Move down
                  </button>
                  <button type="button" className="checklist-edit__remove" onClick={() => remove(it.id)}>
                    Remove
                  </button>
                  <button type="button" className="checklist-edit__done" onClick={() => finish(it.id)}>
                    Done
                  </button>
                </div>
              </li>
            ) : (
              <li key={it.id} className="checklist-edit__row">
                <button
                  type="button"
                  className="checklist-edit__handle"
                  aria-label={`Reorder ${it.text}. Use the up and down arrow keys.`}
                  onKeyDown={(e) => onHandleKey(e, index)}
                  onPointerDown={(e) => onPointerDown(e, it.id)}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerUp}
                >
                  <Icon name="drag" size={18} />
                </button>
                <span className="checklist-edit__text">{it.text}</span>
                <button type="button" className="checklist-edit__pencil" aria-label={`Edit ${it.text}`} onClick={() => setEditing(it.id)}>
                  <Icon name="pencil" size={18} />
                </button>
              </li>
            ),
          )}
        </ul>
      )}
      <button type="button" className="checklist-add" onClick={add}>
        <Icon name="plus" size={18} />
        Add item
      </button>
      <span className="visually-hidden" aria-live="polite">
        {announce}
      </span>
    </div>
  );
}
