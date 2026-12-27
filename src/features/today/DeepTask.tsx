import { Icon } from '../../ui';
import { Sheet } from '../../ui/BottomSheet';
import { DeepCleanTag } from '../../ui/DeepCleanTag';
import { setDone, setItemChecked } from '../../data/today';
import type { Occurrence } from '../../data/types';
import type { Day } from '../../domain/dates';
import { checkedIn, cycleOrder, deepDetails } from '../../domain/deep';
import type { TodayItem } from '../../domain/schedule';
import { TagPill } from './rows';
import './deep-task.css';

/**
 * A deep cleaning task on Today (Figma 67:165): white card with a blue outline, the circle, the
 * name over the "Deep clean" tag and details, an arrow. The circle and the rest of the row are
 * separate controls: the circle finishes it (same as "Good enough!"), the row opens the checklist.
 */
export function DeepTaskRow({
  item,
  own,
  department,
  T,
  onOpen,
}: {
  item: TodayItem;
  own: Occurrence[];
  department: string;
  T: Day;
  onOpen: () => void;
}) {
  const name = item.task.name;
  return (
    <div className={item.done ? 'deep-row is-done' : 'deep-row'}>
      <button
        type="button"
        role="checkbox"
        aria-checked={item.done}
        aria-label={item.done ? name : `Finish ${name}`}
        className={item.done ? 'check is-done' : 'check'}
        onClick={() => setDone(item, !item.done, T)}
      >
        {item.done && <Icon name="check" size={14} />}
      </button>
      <button
        type="button"
        className="deep-row__open"
        onClick={onOpen}
        disabled={item.done}
        aria-label={item.done ? undefined : `Open checklist for ${name}`}
      >
        <span className={item.done ? 'deep-row__name is-done' : 'deep-row__name'}>{name}</span>
        <span className="deep-row__meta">
          <DeepCleanTag />
          <span>{deepDetails(item.task, own, item.inst.key, department, T)}</span>
        </span>
      </button>
      <TagPill tag={item.tag} />
      {!item.done && (
        <span className="deep-row__arrow" aria-hidden>
          <Icon name="chevron-right" size={20} />
        </span>
      )}
    </div>
  );
}

/**
 * The deep cleaning pop-up (Figma 69:481): name, tag and details, notes, the checklist, Good enough!,
 * then Push to a later date / Not needed / Edit task. Every tap is saved right away; closing it
 * leaves the task open with its checks.
 */
export function DeepTaskSheet({
  item,
  own,
  department,
  T,
  onClose,
  onPush,
  onNotNeeded,
  onEdit,
}: {
  item: TodayItem | null;
  own: Occurrence[];
  department: string;
  T: Day;
  onClose: () => void;
  onPush: (i: TodayItem) => void;
  onNotNeeded: (i: TodayItem) => void;
  onEdit: (i: TodayItem) => void;
}) {
  const run = (fn: (i: TodayItem) => void) => () => {
    if (!item) return;
    onClose();
    fn(item);
  };
  const order = item ? cycleOrder(item.task, own, item.inst.key) : [];
  const checked = new Set(item ? checkedIn(item.task, own, item.inst.key) : []);
  const tick = async (id: string) => {
    if (!item) return;
    const finished = await setItemChecked(item, id, !checked.has(id), order.map((i) => i.id), T);
    if (finished) onClose();
  };
  return (
    <Sheet open={!!item} onClose={onClose} labelledBy="deep-sheet-title" className="deep-sheet">
      {item && (
        <>
          <h2 id="deep-sheet-title" className="task-sheet__title">
            {item.task.name}
          </h2>
          <p className="deep-sheet__meta">
            <DeepCleanTag />
            <span>{deepDetails(item.task, own, item.inst.key, department, T)}</span>
          </p>
          {item.task.notes && <p className="deep-sheet__notes">{item.task.notes}</p>}
          <ul className="deep-checklist" aria-label="Checklist">
            {order.map((it) => {
              const on = checked.has(it.id);
              return (
                <li key={it.id}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    className={on ? 'deep-checklist__item is-checked' : 'deep-checklist__item'}
                    onClick={() => tick(it.id)}
                  >
                    <span className="deep-checklist__box" aria-hidden>
                      {on && <Icon name="check" size={14} />}
                    </span>
                    <span className="deep-checklist__text">{it.text}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            className="deep-sheet__done"
            onClick={async () => {
              await setDone(item, true, T);
              onClose();
            }}
          >
            Good enough!
          </button>
          <div className="deep-sheet__options">
            <button type="button" onClick={run(onPush)}>
              Push to a later date
              <Icon name="chevron-right" size={18} />
            </button>
            <button type="button" onClick={run(onNotNeeded)}>
              Not needed
              <Icon name="chevron-right" size={18} />
            </button>
            <button type="button" onClick={run(onEdit)}>
              Edit task
              <Icon name="chevron-right" size={18} />
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}
