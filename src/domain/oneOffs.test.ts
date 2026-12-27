import { describe, expect, it } from 'vitest';
import type { Occurrence, Task } from '../data/types';
import { SEASON_PRESETS } from './tasks';
import { addDays } from './dates';
import { buildToday, plainMeta, rowMeta, type PlanCalendar, type TodayInput } from './schedule';
import { howOneOffShows, oneOffPlace, oneOffWhen, sortOneOffs } from './oneOffs';
import { kindOf } from './kinds';

const cal: PlanCalendar = { weekStart: 0, monthStart: 1, yearStart: 0, seasonStartDates: SEASON_PRESETS.calendar };
const T = '2026-10-15'; // Thursday

let n = 0;
function oneOff(date: string, over: Partial<Task> = {}): Task {
  return {
    id: `x${++n}`,
    createdAt: '2026-10-01T12:00:00.000Z',
    updatedAt: '',
    kind: 'oneOff',
    name: over.name ?? `One-off ${n}`,
    date,
    departmentId: '',
    cadence: 'yearly',
    timingMode: 'every',
    timingValue: null,
    steps: [],
    notes: '',
    paused: true,
    archived: false,
    activeSince: '2026-10-01',
    ...over,
  };
}
const done = (t: Task, completedOn: string): Occurrence => ({
  id: `o${++n}`,
  createdAt: '',
  updatedAt: '',
  taskId: t.id,
  periodStart: t.date!,
  periodEnd: t.date!,
  status: 'done',
  completedAt: `${completedOn}T15:00:00.000Z`,
  completedOn,
});
const view = (oneOffs: Task[], occurrences: Occurrence[] = [], over: Partial<TodayInput> = {}) =>
  buildToday({ today: T, tasks: [], oneOffs, occurrences, cal, clearWhenChecked: false, openedDays: new Set(), ...over });

/** Where it is on Today: 'inProgress', 'comingSoon', 'nowhere' (or 'both', which must never happen) */
function whereIs(t: Task, v = view([t])) {
  const inP = v.inProgress.some((i) => i.task.id === t.id);
  const soon = v.comingSoon.some((g) => g.items.some((i) => i.task.id === t.id));
  return inP && soon ? 'both' : inP ? 'inProgress' : soon ? 'comingSoon' : 'nowhere';
}

describe('one-offs on Today (build plan 4.2)', () => {
  it('8 days away: only in Plan. 7 and 3: Coming Soon. 2: In Progress with Heads up. The day after: Priority', () => {
    expect(whereIs(oneOff(addDays(T, 8)))).toBe('nowhere');
    expect(whereIs(oneOff(addDays(T, 7)))).toBe('comingSoon');
    expect(whereIs(oneOff(addDays(T, 3)))).toBe('comingSoon');
    const two = oneOff(addDays(T, 2));
    expect(whereIs(two)).toBe('inProgress');
    expect(view([two]).inProgress[0].tag).toBe('headsUp');
    const yesterday = oneOff(addDays(T, -1));
    expect(view([yesterday]).inProgress[0]).toMatchObject({ tag: 'priority', priority: true });
    expect(oneOffPlace(addDays(T, -30), T)).toBe('priority');
  });

  it('is never in two places at once, on any day from 10 days before to 3 days after', () => {
    const t = oneOff('2026-10-23');
    for (let d = -10; d <= 3; d++) {
      const day = addDays('2026-10-23', d);
      const where = whereIs(t, buildToday({ today: day, tasks: [], oneOffs: [t], occurrences: [], cal, clearWhenChecked: false, openedDays: new Set() }));
      expect(where).not.toBe('both');
    }
  });

  it('the plumber example: Coming Soon from Oct 16, Heads up from Oct 21, Priority on Oct 24', () => {
    const t = oneOff('2026-10-23', { name: 'Plumber visit' });
    const on = (day: string) => buildToday({ today: day, tasks: [], oneOffs: [t], occurrences: [], cal, clearWhenChecked: false, openedDays: new Set() });
    expect(whereIs(t, on('2026-10-15'))).toBe('nowhere');
    expect(whereIs(t, on('2026-10-16'))).toBe('comingSoon');
    expect(on('2026-10-16').comingSoon[0]).toMatchObject({ label: 'Next week', items: [{ pill: 'Oct 23' }] });
    expect(whereIs(t, on('2026-10-20'))).toBe('comingSoon');
    expect(on('2026-10-21').inProgress[0].tag).toBe('headsUp');
    expect(on('2026-10-23').inProgress[0].tag).toBe('headsUp'); // through the day itself
    expect(on('2026-10-24').inProgress[0].tag).toBe('priority');
  });

  it('one added for today goes straight to In Progress, with no tag', () => {
    const t = oneOff(T, { activeSince: T });
    expect(view([t]).inProgress[0]).toMatchObject({ tag: null, kind: 'locked', done: false });
  });

  it('Coming Soon puts one-offs under This week / Next week, above the month groups', () => {
    // From Sunday Oct 11: Wednesday is this week, next Sunday is next week
    const v = view([oneOff('2026-10-14', { name: 'Wed' }), oneOff('2026-10-18', { name: 'Sun' })], [], { today: '2026-10-11' });
    expect(v.comingSoon.map((g) => g.label)).toEqual(['This week', 'Next week']);
  });

  it('done: crossed out today (so it can be un-checked), then never comes back', () => {
    const t = oneOff(addDays(T, -1));
    expect(view([t], [done(t, T)]).inProgress[0]).toMatchObject({ done: true, tag: null });
    expect(view([t], [done(t, T)], { clearWhenChecked: true }).inProgress).toEqual([]);
    const tomorrow = addDays(T, 1);
    const later = buildToday({ today: tomorrow, tasks: [], oneOffs: [t], occurrences: [done(t, T)], cal, clearWhenChecked: false, openedDays: new Set() });
    expect(whereIs(t, later)).toBe('nowhere');
  });

  it('is never offered in Build Your Day, even if it slips into the repeating list', () => {
    const t = oneOff(addDays(T, -1));
    const v = buildToday({ today: T, tasks: [t], occurrences: [], cal, clearWhenChecked: false, openedDays: new Set() });
    expect(v.offers).toEqual([]);
    expect(v.inProgress).toEqual([]);
  });

  it('details line: "One-off · Oct 23", calm words only', () => {
    const t = oneOff('2026-10-17');
    const row = view([t]).inProgress[0];
    expect(rowMeta(row, '', T)).toEqual({ text: 'One-off · ', emphasis: 'Oct 17', clay: false });
    const p = view([oneOff('2026-10-10')]).inProgress[0];
    expect(rowMeta(p, '', T)).toEqual({ text: 'One-off · Oct 10', clay: true });
    expect(plainMeta(t, 'Kitchen')).toBe('One-off');
  });
});

describe('one-off labels', () => {
  it('soonest first', () => {
    expect(sortOneOffs([oneOff('2026-11-07', { name: 'b' }), oneOff('2026-10-23', { name: 'a' })]).map((t) => t.name)).toEqual(['a', 'b']);
  });
  it('Plan dates', () => {
    expect(oneOffWhen(T, T)).toBe('Today');
    expect(oneOffWhen('2026-10-23', T)).toBe('Friday, October 23');
  });
  it('"How this will show up" matches the Figma screens', () => {
    expect(howOneOffShows(T, T)).toBe('Goes on Today right away, just this once. If you don’t get to it, it moves to Priority tomorrow.');
    expect(howOneOffShows('2026-10-23', T)).toBe('Shows in Coming Soon on October 16, then on Today with a Heads up tag from October 21.');
  });
  it('no scolding words', () => {
    const all = [howOneOffShows(T, T), howOneOffShows('2026-10-17', T), howOneOffShows('2026-10-20', T), howOneOffShows('2026-10-30', T)].join(' ');
    expect(all).not.toMatch(/overdue|late|fail|missed|due soon/i);
  });
});

describe('task kinds', () => {
  it('rows saved before this update are regular', () => {
    expect(kindOf({})).toBe('regular');
    expect(kindOf({ kind: 'deep' })).toBe('deep');
  });
});
