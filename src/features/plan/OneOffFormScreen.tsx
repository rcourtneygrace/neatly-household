import { useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { goBack } from '../../ui/goBack';
import { ChoiceGroup } from '../../ui/controls';
import { DateField } from '../../ui/DateField';
import { useNow } from '../../ui/useNow';
import { useHouseholdDay } from '../../data/day';
import { saveOneOff, useTask } from '../../data/tasks';
import type { Task } from '../../data/types';
import { addDays, toDay, type Day } from '../../domain/dates';
import { isOneOff } from '../../domain/kinds';
import { howOneOffShows } from '../../domain/oneOffs';
import '../records/record-form.css';
import './task-form.css';

/**
 * Add a one-off (Figma 68:213 For today, 68:294 For later): task name, When (Today | Pick a date),
 * the date, optional notes. No department and no cadence. Opened from Today's In Progress list
 * and from Plan's One-off side; editing uses the same form.
 */
export function OneOffFormScreen() {
  const { id } = useParams();
  const existing = useTask(id);
  const now = useNow();
  const T = useHouseholdDay(now) ?? toDay(now);
  if (id && existing === undefined) return null;
  if (id && (!existing || !isOneOff(existing))) return <Navigate to="/plan" replace />;
  return <OneOffForm existing={existing ?? undefined} T={T} />;
}

type When = 'today' | 'later';

function OneOffForm({ existing, T }: { existing?: Task; T: Day }) {
  const navigate = useNavigate();
  const startsLater = !!existing?.date && existing.date > T;
  const [name, setName] = useState(existing?.name ?? '');
  const [when, setWhen] = useState<When>(startsLater ? 'later' : 'today');
  const [date, setDate] = useState<Day | ''>(startsLater ? existing!.date! : '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const day = when === 'today' ? T : date;
  const back = () => goBack(navigate, '/today');

  const onSave = async () => {
    if (!name.trim()) {
      setError('Give this task a name.');
      return;
    }
    if (!day) {
      setError('Pick a day for this task.');
      return;
    }
    setSaving(true);
    try {
      await saveOneOff({ name, date: day, notes }, existing?.id);
      back();
    } catch {
      setError('Something went wrong saving. Please try again.');
      setSaving(false);
    }
  };

  return (
    <div className="sheet-screen">
      <form
        className="sheet"
        onSubmit={(e) => {
          e.preventDefault();
          onSave();
        }}
      >
        <div className="sheet__handle" aria-hidden />
        <h1 className="sheet__title">{existing ? 'Edit task' : 'Add a one-off'}</h1>

        <label className="field">
          <span className="field__label">Task name</span>
          <input
            className="text-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus={!existing}
            autoComplete="off"
            enterKeyHint="done"
            required
            aria-required="true"
          />
        </label>

        <ChoiceGroup<When>
          label="When"
          value={when}
          choices={[
            { value: 'today', label: 'Today' },
            { value: 'later', label: 'Pick a date' },
          ]}
          onChange={(w) => {
            setWhen(w);
            if (w === 'later' && !date) setDate(addDays(T, 1));
          }}
        />

        {when === 'later' && (
          <div className="field">
            <span className="field__label" id="one-off-date">
              Date
            </span>
            <DateField value={date} min={addDays(T, 1)} onChange={setDate} label="Date" />
          </div>
        )}

        <label className="field">
          <span className="field__label">Notes (optional)</span>
          <textarea className="text-input textarea" value={notes} rows={3} onChange={(e) => setNotes(e.target.value)} />
        </label>

        {day && (
          <div className="show-up" aria-live="polite">
            <p className="show-up__title">How this will show up</p>
            <p className="show-up__text">{howOneOffShows(day, T)}</p>
          </div>
        )}

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <div className="sheet__spacer" />
        <div className="sheet__actions">
          <button type="button" className="cancel-button" onClick={back}>
            Cancel
          </button>
          <button type="submit" className="save-button" disabled={saving}>
            {existing ? 'Save changes' : 'Add it'}
          </button>
        </div>
      </form>
    </div>
  );
}
