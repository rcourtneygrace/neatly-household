import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Icon } from '../../ui';
import { goBack } from '../../ui/goBack';
import { ChoiceGroup, Toggle } from '../../ui/controls';
import { updateHousehold, useHousehold } from '../../data/hooks';
import type { Household, Weekday } from '../../data/types';
import { MONTHS, WEEKDAYS, WEEKDAYS_SHORT, seasonsSummary, weekendText } from '../../domain/tasks';
import { workDaysOf } from '../../domain/hours';
import '../records/record-form.css';
import '../plan/plan.css';
import './plan-settings.css';

/** Plan Settings (Figma 16:2803): how the week, month and year are counted. */
export function PlanSettingsScreen() {
  const household = useHousehold();
  if (!household) return null;
  return <PlanSettingsForm key={household.id} household={household} />;
}

function PlanSettingsForm({ household }: { household: Household }) {
  const navigate = useNavigate();
  const [weekStart, setWeekStart] = useState<Weekday>(household.weekStart);
  const [monthStart, setMonthStart] = useState(household.monthStart);
  const [yearStart, setYearStart] = useState(household.yearStart);
  const [clearWhenChecked, setClear] = useState(household.clearWhenChecked);
  const [workDays, setWorkDays] = useState<Weekday[]>(() => workDaysOf(household.businessHours));
  const [weekendRoutines, setWeekendRoutines] = useState(household.businessHours.weekendRoutines !== false);
  const [setDayOnly, setSetDayOnly] = useState(!!household.businessHours.weekendSetDayOnly);
  const [error, setError] = useState<string>();
  const weekendDays = ([0, 1, 2, 3, 4, 5, 6] as Weekday[]).filter((d) => !workDays.includes(d));
  // The day picker runs from the week's first day
  const weekOrder = Array.from({ length: 7 }, (_, i) => ((weekStart + i) % 7) as Weekday);

  const toggleDay = (d: Weekday) => {
    setError(undefined);
    setWorkDays((days) => (days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort()));
  };
  const changes = () => ({
    weekStart,
    monthStart,
    yearStart,
    clearWhenChecked,
    businessHours: { ...household.businessHours, workDays, weekendRoutines, weekendSetDayOnly: setDayOnly },
  });
  const onSave = async () => {
    if (workDays.length === 0) {
      setError('Pick at least one weekday.');
      return;
    }
    await updateHousehold(changes());
    goBack(navigate, '/settings');
  };

  return (
    <main className="pushed">
      <header className="pushed__header">
        <button type="button" className="pushed__back" onClick={() => goBack(navigate, '/settings')}>
          <Icon name="chevron-left" size={22} label="Back" />
        </button>
        <div>
          <h1 className="pushed__title">Plan Settings</h1>
          <p className="pushed__subtitle">How your week, month and year are counted</p>
        </div>
      </header>

      <Select label="Week starts on" value={weekStart} onChange={(v) => setWeekStart(Number(v) as Weekday)}>
        {WEEKDAYS.map((d, i) => (
          <option key={d} value={i}>
            {d}
          </option>
        ))}
      </Select>

      <div className="choice-field">
        <span className="field__label" id="weekdays-label">
          Weekdays
        </span>
        <div className="choice-group weekday-picker" role="group" aria-labelledby="weekdays-label">
          {weekOrder.map((d) => {
            const on = workDays.includes(d);
            return (
              <button
                key={d}
                type="button"
                aria-pressed={on}
                aria-label={WEEKDAYS[d]}
                className={on ? 'choice is-selected' : 'choice'}
                onClick={() => toggleDay(d)}
              >
                {WEEKDAYS_SHORT[d]}
              </button>
            );
          })}
        </div>
        <p className="weekday-picker__hint">
          {weekendDays.length ? `Weekend: ${weekendText(workDays)}` : 'No weekend'}
        </p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </div>

      {weekendDays.length > 0 && (
        <div className="plan-settings__toggle plan-settings__toggle--weekend">
          <Toggle
            title="Opening and Closing on weekends"
            hint={`Show them on ${weekendText(workDays)} too`}
            checked={weekendRoutines}
            onChange={setWeekendRoutines}
          />
        </div>
      )}

      {weekendDays.length > 0 && (
        <div className="plan-settings__weekend-tasks">
          <ChoiceGroup
            label="In Progress on weekends"
            value={setDayOnly ? 'setDay' : 'all'}
            choices={[
              { value: 'all', label: 'All tasks' },
              { value: 'setDay', label: 'Set-day tasks only' },
            ]}
            onChange={(v) => setSetDayOnly(v === 'setDay')}
          />
          {setDayOnly && <p className="weekday-picker__hint">Only tasks set for that day. Plan my day is still there.</p>}
        </div>
      )}

      <Select label="Month starts on" value={monthStart} onChange={(v) => setMonthStart(Number(v))}>
        {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
          <option key={d} value={d}>
            Day {d}
          </option>
        ))}
      </Select>

      <Select label="Year starts in" value={yearStart} onChange={(v) => setYearStart(Number(v))}>
        {MONTHS.map((m, i) => (
          <option key={m} value={i}>
            {m}
          </option>
        ))}
      </Select>

      <div className="field">
        <span className="field__label" id="seasons-label">
          Seasons begin
        </span>
        <Link
          to="/settings/plan/seasons"
          className="link-field"
          aria-labelledby="seasons-label seasons-value"
          // keep choices made above before leaving for the Seasons screen
          onClick={() => workDays.length > 0 && updateHousehold(changes())}
        >
          <span id="seasons-value">{seasonsSummary(household.seasonStartDates)}</span>
          <Icon name="chevron-right" size={18} />
        </Link>
      </div>

      <div className="plan-settings__toggle">
        <Toggle
          title="Clear items when checked"
          hint="Move done items out of the list"
          checked={clearWhenChecked}
          onChange={setClear}
        />
      </div>

      <div className="pushed__spacer" />
      <div className="pushed__actions">
        <button type="button" className="save-button" onClick={onSave}>
          Save
        </button>
      </div>
    </main>
  );
}

function Select({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: number;
  onChange: (v: string) => void;
  children: ReactNode;
}) {
  return (
    <label className="field">
      <span className="field__label">{label}</span>
      <span className="select-wrap">
        <select value={value} onChange={(e) => onChange(e.target.value)}>
          {children}
        </select>
        <Icon name="chevron-down" size={18} />
      </span>
    </label>
  );
}
