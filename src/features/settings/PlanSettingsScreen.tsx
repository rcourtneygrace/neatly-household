import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Icon } from '../../ui';
import { goBack } from '../../ui/goBack';
import { ChoiceGroup, Toggle } from '../../ui/controls';
import { updateHousehold, useHousehold } from '../../data/hooks';
import type { BusinessHours, Household, Weekday } from '../../data/types';
import { MONTHS, WEEKDAYS, WEEKDAYS_SHORT, seasonsSummary, weekendText } from '../../domain/tasks';
import { workDaysOf } from '../../domain/hours';
import { Group } from './rows';
import '../records/record-form.css';
import '../plan/plan.css';
import './plan-settings.css';

/**
 * Plan Settings: your week (weekdays and weekends), when tasks reset (week, month, year, seasons)
 * and Today's list. Each change saves right away, like Business hours.
 */
export function PlanSettingsScreen() {
  const household = useHousehold();
  if (!household) return null;
  return <PlanSettingsForm household={household} />;
}

function PlanSettingsForm({ household }: { household: Household }) {
  const navigate = useNavigate();
  const hours = household.businessHours;
  const workDays = workDaysOf(hours);
  const weekend = ([0, 1, 2, 3, 4, 5, 6] as Weekday[]).filter((d) => !workDays.includes(d));
  // The day picker runs from the week's first day
  const weekOrder = Array.from({ length: 7 }, (_, i) => ((household.weekStart + i) % 7) as Weekday);
  const [lastDayNote, setLastDayNote] = useState(false);

  const save = (changes: Partial<Household>) => updateHousehold(changes);
  const saveHours = (changes: Partial<BusinessHours>) => save({ businessHours: { ...hours, ...changes } });

  const toggleDay = (d: Weekday) => {
    const on = workDays.includes(d);
    if (on && workDays.length === 1) {
      setLastDayNote(true); // keep at least one weekday
      return;
    }
    setLastDayNote(false);
    saveHours({ workDays: on ? workDays.filter((x) => x !== d) : ([...workDays, d].sort() as Weekday[]) });
  };

  return (
    <main className="pushed plan-settings">
      <header className="pushed__header">
        <button type="button" className="pushed__back" onClick={() => goBack(navigate, '/settings')}>
          <Icon name="chevron-left" size={22} label="Back" />
        </button>
        <div>
          <h1 className="pushed__title">Plan Settings</h1>
          <p className="pushed__subtitle">Your week, and when tasks reset</p>
        </div>
      </header>

      <div className="plan-settings__groups">
        <Group title="Your week">
          <div className="ps-row ps-row--stack">
            <span className="ps-row__label" id="weekdays-label">
              Weekdays
            </span>
            <div className="choice-group" role="group" aria-labelledby="weekdays-label">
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
            <p className="ps-row__hint" role={lastDayNote ? 'alert' : undefined}>
              {lastDayNote ? 'Keep at least one weekday.' : weekend.length ? `Weekend: ${weekendText(workDays)}` : 'No weekend'}
            </p>
          </div>

          {weekend.length > 0 && (
            <>
              <div className="ps-row ps-row--toggle">
                <Toggle
                  title="Opening and Closing on weekends"
                  hint={`Show them on ${weekendText(workDays)} too`}
                  checked={hours.weekendRoutines !== false}
                  onChange={(v) => saveHours({ weekendRoutines: v })}
                />
              </div>
              <div className="ps-row ps-row--stack">
                <ChoiceGroup
                  label="In Progress on weekends"
                  value={hours.weekendSetDayOnly ? 'setDay' : 'all'}
                  choices={[
                    { value: 'all', label: 'All tasks' },
                    { value: 'setDay', label: 'Set-day tasks only' },
                  ]}
                  onChange={(v) => saveHours({ weekendSetDayOnly: v === 'setDay' })}
                />
                {hours.weekendSetDayOnly && (
                  <p className="ps-row__hint ps-row__hint--tight">Only tasks set for that day. Add a task is still there.</p>
                )}
              </div>
            </>
          )}
        </Group>

        <Group title="When tasks reset" footer="When weekly, monthly, yearly and seasonal tasks start over.">
          <SelectRow label="Week starts on" value={household.weekStart} onChange={(v) => save({ weekStart: Number(v) as Weekday })}>
            {WEEKDAYS.map((d, i) => (
              <option key={d} value={i}>
                {d}
              </option>
            ))}
          </SelectRow>
          <SelectRow label="Month starts on" value={household.monthStart} onChange={(v) => save({ monthStart: Number(v) })}>
            {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
              <option key={d} value={d}>
                Day {d}
              </option>
            ))}
          </SelectRow>
          <SelectRow label="Year starts in" value={household.yearStart} onChange={(v) => save({ yearStart: Number(v) })}>
            {MONTHS.map((m, i) => (
              <option key={m} value={i}>
                {m}
              </option>
            ))}
          </SelectRow>
          <Link to="/settings/plan/seasons" className="ps-row ps-row--inline ps-row--link">
            <span className="ps-row__label">Seasons begin</span>
            <span className="ps-row__value">{seasonsSummary(household.seasonStartDates)}</span>
            <Icon name="chevron-right" size={18} />
          </Link>
        </Group>

        <Group title="Today's list">
          <div className="ps-row ps-row--toggle">
            <Toggle
              title="Clear items when checked"
              hint="Move done items out of the list"
              checked={household.clearWhenChecked}
              onChange={(v) => save({ clearWhenChecked: v })}
            />
          </div>
        </Group>
      </div>
    </main>
  );
}

/** Label on the left, current value on the right; tapping opens the iPhone picker. */
function SelectRow({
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
    <label className="ps-row ps-row--inline">
      <span className="ps-row__label">{label}</span>
      <span className="ps-row__select">
        <select value={value} onChange={(e) => onChange(e.target.value)}>
          {children}
        </select>
        <Icon name="chevron-down" size={16} />
      </span>
    </label>
  );
}
