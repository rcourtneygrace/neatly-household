import { describe, expect, it } from 'vitest';
import type { Occurrence, Task } from '../data/types';
import { SEASON_PRESETS } from './tasks';
import { needsLove, recentTaskStats, usuallySkipped, type AnalysisInput } from './analysis';
import type { PlanCalendar, VacationSpan } from './schedule';

const cal: PlanCalendar = { weekStart: 0, monthStart: 1, yearStart: 0, seasonStartDates: SEASON_PRESETS.calendar };
const T = '2026-12-10';
let n = 0;
function deep(over: Partial<Task> = {}): Task {
  return {
    id: `d${++n}`,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '',
    kind: 'deep',
    checklist: [
      { id: 'a', text: 'Empty the shelves' },
      { id: 'b', text: 'Vacuum the coils' },
    ],
    name: 'Fridge',
    departmentId: 'k',
    cadence: 'monthly',
    timingMode: 'every',
    timingValue: null,
    steps: [],
    notes: '',
    paused: false,
    archived: false,
    activeSince: '2026-08-01',
    ...over,
  };
}
const months = (y: number, m: number) => {
  const start = `${y}-${String(m).padStart(2, '0')}-01`;
  const end = new Date(y, m, 0).getDate();
  return { start, end: `${y}-${String(m).padStart(2, '0')}-${end}` };
};
function done(t: Task, m: number, checked: string[] = ['a', 'b']): Occurrence {
  const { start, end } = months(2026, m);
  return { id: `${t.id}|${start}`, createdAt: '', updatedAt: '', taskId: t.id, periodStart: start, periodEnd: end, status: 'done', completedAt: `${start}T12:00:00.000Z`, completedOn: start, checked };
}
function notNeeded(t: Task, m: number): Occurrence {
  return { ...done(t, m), status: 'deferred', completedAt: null, completedOn: null };
}
const love = (t: Task, occurrences: Occurrence[], vacations: VacationSpan[] = []) => {
  const input: AnalysisInput = { today: T, tasks: [t], occurrences, dayLogs: [], cal, vacations };
  return needsLove(recentTaskStats(input)[0]);
};

describe('"Could use some love" (Step 7)', () => {
  it('two missed months show the card; one does not', () => {
    const t = deep();
    expect(love(t, [done(t, 8), done(t, 9), done(t, 10)])).toBe(0); // November missed only
    expect(love(t, [done(t, 8), done(t, 9)])).toBe(2); // October and November
  });

  it('one missed year does', () => {
    const t = deep({ cadence: 'yearly', activeSince: '2025-01-01' });
    expect(love(t, [])).toBeGreaterThan(0);
  });

  it('"Good enough!" and "Not needed" never lead to it', () => {
    const t = deep();
    expect(love(t, [done(t, 10, ['a']), done(t, 11, [])])).toBe(0);
    expect(love(t, [notNeeded(t, 10), notNeeded(t, 11)])).toBe(0);
    expect(love(t, [done(t, 8), notNeeded(t, 11)])).toBe(0); // Not needed ends the run
  });

  it('neither does vacation mode', () => {
    const t = deep();
    expect(love(t, [done(t, 8), done(t, 9)], [{ startDate: '2026-10-20', endDate: '2026-12-05' }])).toBe(0);
  });

  it('goes away once it is done this cycle, or given a day', () => {
    const t = deep();
    expect(love(t, [done(t, 8), done(t, 9), done(t, 12)])).toBe(0);
    const given: Occurrence = { ...done(t, 12), status: 'open', completedAt: null, completedOn: null, pinned: true, plannedFor: '2026-12-14' };
    expect(love(t, [done(t, 8), done(t, 9), given])).toBe(0);
  });

  it('regular tasks never get it', () => {
    const t = deep({ kind: undefined, checklist: undefined });
    expect(love(t, [])).toBe(0);
  });
});

describe('an item left undone cycle after cycle', () => {
  const stats = (t: Task, occurrences: Occurrence[]) =>
    recentTaskStats({ today: T, tasks: [t], occurrences, dayLogs: [], cal })[0];
  it('after 3 finished cycles in a row', () => {
    const t = deep();
    expect(usuallySkipped(stats(t, [done(t, 9, ['a']), done(t, 10, ['a']), done(t, 11, ['a'])]))).toBe('Vacuum the coils');
    expect(usuallySkipped(stats(t, [done(t, 9, ['a', 'b']), done(t, 10, ['a']), done(t, 11, ['a'])]))).toBeNull();
  });
});
