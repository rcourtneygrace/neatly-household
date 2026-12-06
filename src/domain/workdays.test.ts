import { describe, expect, it } from 'vitest';
import type { BusinessHours, Task } from '../data/types';
import { hoursOn, isWorkDay, routinesOn } from './hours';
import { buildToday, type PlanCalendar } from './schedule';
import { instancesBetween } from './analysis';
import { cleanTiming, daysText, weekendText, previewText, scheduleLabel, SEASON_PRESETS } from './tasks';

// Works Tuesday to Saturday; weekend is Sunday and Monday
const hours: BusinessHours = {
  weekdayOpen: '07:00',
  weekdayClose: '21:00',
  weekendOpen: '09:00',
  weekendClose: '22:00',
  workDays: [2, 3, 4, 5, 6],
};
const cal: PlanCalendar = { weekStart: 0, monthStart: 1, yearStart: 0, seasonStartDates: SEASON_PRESETS.calendar, businessHours: hours };
const SAT = '2026-10-17';
const SUN = '2026-10-18';
const MON = '2026-10-19';
const TUE = '2026-10-20';

function daily(id: string, timingValue: Task['timingValue']): Task {
  return {
    id,
    createdAt: '2026-01-01T12:00:00.000Z',
    updatedAt: '',
    name: id,
    departmentId: 'kitchen',
    cadence: 'daily',
    timingMode: timingValue ? 'specific' : 'every',
    timingValue,
    steps: [],
    notes: '',
    paused: false,
    archived: false,
    activeSince: '2026-10-01',
  };
}
const every = daily('every', null);
const weekdays = daily('weekdays', 'weekdays');
const weekends = daily('weekends', 'weekends');
const dailyOn = (day: string, openedDays = new Set<string>()) =>
  buildToday({ today: day, tasks: [every, weekdays, weekends], occurrences: [], cal, clearWhenChecked: false, openedDays })
    .daily.map((i) => i.task.id)
    .sort();

describe('the household week', () => {
  it('uses its own weekdays for hours', () => {
    expect(isWorkDay(SAT, hours)).toBe(true);
    expect(isWorkDay(MON, hours)).toBe(false);
    expect(hoursOn(MON, hours).open).toBe('09:00');
    expect(hoursOn(SAT, hours).open).toBe('07:00');
  });
  it('defaults to Monday to Friday', () => {
    const plain = { ...hours, workDays: undefined };
    expect(isWorkDay(MON, plain)).toBe(true);
    expect(isWorkDay(SAT, plain)).toBe(false);
  });
  it('shows Opening and Closing on weekends unless turned off', () => {
    expect(routinesOn(SUN, hours)).toBe(true);
    expect(routinesOn(SUN, { ...hours, weekendRoutines: false })).toBe(false);
    expect(routinesOn(TUE, { ...hours, weekendRoutines: false })).toBe(true);
  });
});

describe('daily tasks by day', () => {
  it('show on the matching days only', () => {
    expect(dailyOn(SAT)).toEqual(['every', 'weekdays']);
    expect(dailyOn(SUN)).toEqual(['every', 'weekends']);
    expect(dailyOn(TUE)).toEqual(['every', 'weekdays']);
  });
  it('roll over as Priority only from a day they showed', () => {
    const view = (day: string, opened: string) =>
      buildToday({ today: day, tasks: [weekdays, weekends], occurrences: [], cal, clearWhenChecked: false, openedDays: new Set([opened]) });
    // Sunday after an opened Saturday: the weekend task did not show Saturday, so no Priority
    expect(view(SUN, SAT).daily.find((i) => i.task.id === 'weekends')?.priority).toBe(false);
    // Monday after an opened Sunday: the weekend task carries over
    expect(view(MON, SUN).daily.find((i) => i.task.id === 'weekends')?.priority).toBe(true);
  });
  it('count in Analysis only on their days', () => {
    expect(instancesBetween(weekdays, SAT, TUE, cal).map((i) => i.key)).toEqual([SAT, TUE]);
    expect(instancesBetween(weekends, SAT, TUE, cal).map((i) => i.key)).toEqual([SUN, MON]);
  });
});

describe('daily timing text', () => {
  it('keeps the chosen days when saved', () => {
    expect(cleanTiming({ cadence: 'daily', timingMode: 'specific', timingValue: 'weekends' }).timingValue).toBe('weekends');
    expect(cleanTiming({ cadence: 'daily', timingMode: 'every', timingValue: null }).timingValue).toBe(null);
  });
  it('labels and previews', () => {
    expect(scheduleLabel({ cadence: 'daily', timingMode: 'specific', timingValue: 'weekdays' })).toBe('Weekdays');
    expect(daysText([2, 3, 4, 5, 6])).toBe('Tue – Sat');
    expect(daysText([0, 1])).toBe('Mon and Sun');
    expect(daysText([0, 1], 0)).toBe('Sun and Mon');
    expect(weekendText([1, 2, 3, 4, 5])).toBe('Sat and Sun');
    expect(weekendText([2, 3, 4, 5, 6])).toBe('Sun and Mon');
    expect(previewText({ cadence: 'daily', timingMode: 'specific', timingValue: 'weekends' }, [2, 3, 4, 5, 6], 0)).toContain(
      'every weekend day (Sun and Mon)',
    );
  });
});
