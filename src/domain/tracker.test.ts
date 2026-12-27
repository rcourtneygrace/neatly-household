import { describe, expect, it } from 'vitest';
import type { Occurrence, Task } from '../data/types';
import type { PlanCalendar } from './schedule';
import { SEASON_PRESETS } from './tasks';
import { doneText, elapsed, paceText, periodTracker, periodTrackers, resetText, timeLeftText, type PeriodTracker } from './tracker';

const cal: PlanCalendar = { weekStart: 0, monthStart: 1, yearStart: 0, seasonStartDates: SEASON_PRESETS.calendar };
const T = '2026-10-15'; // Thursday

let n = 0;
const task = (over: Partial<Task>): Task => ({
  id: `t${++n}`,
  createdAt: '',
  updatedAt: '',
  name: `Task ${n}`,
  departmentId: 'kitchen',
  cadence: 'weekly',
  timingMode: 'every',
  timingValue: null,
  steps: [],
  notes: '',
  paused: false,
  archived: false,
  activeSince: '2026-01-01',
  ...over,
});
const occ = (t: Task, periodStart: string, status: Occurrence['status'] = 'done'): Occurrence => ({
  id: `o${++n}`,
  createdAt: '',
  updatedAt: '',
  taskId: t.id,
  periodStart,
  periodEnd: periodStart,
  status,
});

describe('periodTracker', () => {
  it('on a Thursday: 3 days left in the week, starting fresh Sunday', () => {
    const p = periodTracker('weekly', [], [], T, cal);
    expect([p.start, p.end, p.daysLeft, p.totalDays]).toEqual(['2026-10-11', '2026-10-17', 3, 7]);
    expect(timeLeftText(p)).toBe('3 days left');
    expect(resetText(p)).toBe('Starts fresh Sunday');
    expect(elapsed(p)).toBeCloseTo(5 / 7);
    expect(resetText(periodTracker('weekly', [], [], '2026-10-11', cal))).toBe('Starts fresh next Sunday');
  });

  it('counts weekly tasks with no set day, leaving out set-day, paused and not-needed ones', () => {
    const a = task({});
    const b = task({});
    const c = task({});
    const laundry = task({ timingMode: 'specific', timingValue: [1] });
    const paused = task({ paused: true });
    const p = periodTracker('weekly', [a, b, c, laundry, paused], [occ(a, '2026-10-11'), occ(b, '2026-10-11', 'deferred'), occ(c, '2026-10-04')], T, cal);
    expect([p.done, p.total]).toEqual([1, 2]);
    expect(doneText(p)).toBe('1 of 2 done');
  });

  it('counts monthly set days and only the season and month a task is set for', () => {
    const fifteenth = task({ cadence: 'monthly', timingMode: 'specific', timingValue: 28 });
    const fall = task({ cadence: 'seasonal', timingMode: 'specific', timingValue: ['fall'] });
    const spring = task({ cadence: 'seasonal', timingMode: 'specific', timingValue: ['spring'] });
    const october = task({ cadence: 'yearly', timingMode: 'specific', timingValue: 9 });
    const all = periodTrackers([fifteenth, fall, spring, october], [occ(october, '2026-10-01')], T, cal);
    expect([all.monthly.total, all.seasonal.total, all.yearly.total, all.yearly.done]).toEqual([1, 1, 1, 1]);
    expect(all.seasonal.name).toBe('Fall');
    expect(resetText(all.yearly)).toBe('Starts fresh January 1');
    expect(timeLeftText(all.yearly)).toBe('2 months left');
  });
});

describe('words', () => {
  const p = (daysLeft: number, done: number, total: number) => ({ daysLeft, done, total, totalDays: 30 }) as PeriodTracker;
  it.each([
    [3, 0, 6, 'About 2 a day'],
    [3, 1, 4, 'About 1 a day'],
    [10, 0, 3, 'About 1 every 3 days'],
    [80, 0, 2, 'About 1 every 5 weeks'],
    [5, 4, 4, ''],
  ])('pace with %i days left, %i of %i done', (d, done, total, text) => {
    expect(paceText(p(d, done, total))).toBe(text);
  });
  it('done and time left', () => {
    expect(doneText(p(3, 4, 4))).toBe('All 4 done');
    expect(doneText(p(3, 0, 0))).toBe('Nothing to do');
    expect(timeLeftText(p(1, 0, 0))).toBe('Last day');
    expect(timeLeftText(p(30, 0, 0))).toBe('4 weeks left');
  });
});
