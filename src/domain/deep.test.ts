import { describe, expect, it } from 'vitest';
import type { Occurrence, Task } from '../data/types';
import { SEASON_PRESETS } from './tasks';
import { buildToday, type PlanCalendar } from './schedule';
import { cycleOrder, deepDetails, deepPreviewText, waited } from './deep';

const cal: PlanCalendar = { weekStart: 0, monthStart: 1, yearStart: 0, seasonStartDates: SEASON_PRESETS.calendar };

const ITEMS = ['Empty the shelves', 'Wipe the shelves', 'Wash the drawers', 'Toss expired food', 'Wipe the door seals', 'Vacuum the coils'];
let n = 0;
function fridge(over: Partial<Task> = {}): Task {
  return {
    id: `d${++n}`,
    createdAt: '2026-09-01T12:00:00.000Z',
    updatedAt: '',
    kind: 'deep',
    checklist: ITEMS.map((text, i) => ({ id: `i${i}`, text })),
    name: 'Fridge, inside and out',
    departmentId: 'kitchen',
    cadence: 'monthly',
    timingMode: 'every',
    timingValue: null,
    steps: [],
    notes: '',
    paused: false,
    archived: false,
    activeSince: '2026-09-01',
    ...over,
  };
}
const idsOf = (names: string[]) => names.map((t) => `i${ITEMS.indexOf(t)}`);
function cycle(t: Task, start: string, end: string, over: Partial<Occurrence> = {}): Occurrence {
  return { id: `${t.id}|${start}`, createdAt: '', updatedAt: '', taskId: t.id, periodStart: start, periodEnd: end, status: 'open', ...over };
}
const view = (tasks: Task[], occurrences: Occurrence[], today: string) =>
  buildToday({ today, tasks, occurrences, cal, clearWhenChecked: false, openedDays: new Set() });

describe('checklist order at reset (build plan 3.4)', () => {
  it('the fridge example gives exactly the November order', () => {
    const t = fridge();
    const oct = cycle(t, '2026-10-01', '2026-10-31', {
      status: 'done',
      completedAt: '2026-10-20T18:00:00.000Z',
      completedOn: '2026-10-20',
      checked: idsOf(['Empty the shelves', 'Wipe the shelves', 'Toss expired food']),
    });
    expect(cycleOrder(t, [oct], '2026-11-01').map((i) => i.text)).toEqual([
      'Wash the drawers',
      'Wipe the door seals',
      'Vacuum the coils',
      'Empty the shelves',
      'Wipe the shelves',
      'Toss expired food',
    ]);
  });

  it('checking in a different sequence in the same cycle gives the same result (cycles, not times)', () => {
    const t = fridge();
    const oct = cycle(t, '2026-10-01', '2026-10-31', { status: 'done', checked: idsOf(['Toss expired food', 'Empty the shelves', 'Wipe the shelves']) });
    expect(cycleOrder(t, [oct], '2026-11-01').map((i) => i.text).slice(3)).toEqual(['Empty the shelves', 'Wipe the shelves', 'Toss expired food']);
  });

  it('never-done items come first, then the longest since last done', () => {
    const t = fridge();
    const sep = cycle(t, '2026-09-01', '2026-09-30', { status: 'done', checked: idsOf(['Vacuum the coils']) });
    const oct = cycle(t, '2026-10-01', '2026-10-31', { status: 'done', checked: idsOf(['Empty the shelves', 'Wipe the shelves', 'Wash the drawers', 'Toss expired food']) });
    expect(cycleOrder(t, [sep, oct], '2026-11-01').map((i) => i.text)).toEqual([
      'Wipe the door seals',
      'Vacuum the coils',
      'Empty the shelves',
      'Wipe the shelves',
      'Wash the drawers',
      'Toss expired food',
    ]);
  });

  it('nothing moves while a cycle is open: the stored order wins over new checks', () => {
    const t = fridge();
    const order = ['i2', 'i4', 'i5', 'i0', 'i1', 'i3'];
    const nov = cycle(t, '2026-11-01', '2026-11-30', { order, checked: ['i2', 'i4'] });
    expect(cycleOrder(t, [nov], '2026-11-01').map((i) => i.id)).toEqual(order);
  });

  it('an item added mid-cycle goes to the bottom until the next reset', () => {
    const t = fridge();
    t.checklist = [{ id: 'new', text: 'Wipe the top', addedOn: '2026-11-10' }, ...t.checklist!];
    expect(cycleOrder(t, [], '2026-11-01').at(-1)?.id).toBe('new');
    expect(cycleOrder(t, [], '2026-12-01')[0].id).toBe('new');
  });

  it('checks in an unfinished cycle still count for the next order', () => {
    const t = fridge();
    const oct = cycle(t, '2026-10-01', '2026-10-31', { status: 'open', checked: idsOf(['Empty the shelves']) });
    expect(cycleOrder(t, [oct], '2026-11-01').at(-1)?.text).toBe('Empty the shelves');
  });
});

describe('deep cleaning never moves to Priority (3.6)', () => {
  it('an unfinished cycle simply ends: nothing carried over, offered fresh next month', () => {
    const t = fridge();
    const oct = cycle(t, '2026-10-01', '2026-10-31', { checked: ['i0'] });
    const v = view([t], [oct], '2026-11-03');
    expect([...v.inProgress, ...v.offers].some((i) => i.priority)).toBe(false);
    expect(v.offers[0]).toMatchObject({ priority: false, tag: null });
    expect(v.offers[0].inst.key).toBe('2026-11-01');
  });

  it('a pick left unfinished at the end of the cycle is not carried into the next', () => {
    const t = fridge();
    const oct = cycle(t, '2026-10-01', '2026-10-31', { plannedFor: '2026-10-30' });
    const v = view([t], [oct], '2026-11-02');
    expect(v.inProgress).toEqual([]);
  });

  it('with a set day: Heads up through the day, then no tag, still available until the month ends', () => {
    const t = fridge({ timingMode: 'specific', timingValue: 17 });
    expect(view([t], [], '2026-10-15').offers[0].tag).toBe('headsUp');
    expect(view([t], [], '2026-10-17').inProgress[0]).toMatchObject({ tag: 'headsUp', priority: false });
    const after = view([t], [], '2026-10-24');
    expect(after.offers[0]).toMatchObject({ tag: null, priority: false });
    const next = view([t], [], '2026-11-01');
    expect([...next.inProgress, ...next.offers].some((i) => i.priority)).toBe(false);
  });

  it('Not needed clears it for this cycle only', () => {
    const t = fridge();
    const oct = cycle(t, '2026-10-01', '2026-10-31', { status: 'deferred' });
    expect(view([t], [oct], '2026-10-15').offers).toEqual([]);
    expect(view([t], [oct], '2026-11-02').offers).toHaveLength(1);
  });

  it('on Today, deep tasks come right after Priority, longest-waiting first', () => {
    const oven = fridge({ name: 'Oven', activeSince: '2026-03-01' });
    const fr = fridge({ name: 'Fridge' });
    const T = '2026-10-15';
    const picks = [oven, fr].map((t) => cycle(t, '2026-10-01', '2026-10-31', { plannedFor: T }));
    const v = view([fr, oven], picks, T);
    expect(v.inProgress.map((i) => i.task.name)).toEqual(['Oven', 'Fridge']);
  });
});

describe('details and wording', () => {
  const t = fridge();
  it('"Kitchen · 3 of 6 done", "Last done in July", or the cadence', () => {
    const nov = cycle(t, '2026-11-01', '2026-11-30', { checked: ['i0', 'i1', 'i2'] });
    expect(deepDetails(t, [nov], '2026-11-01', 'Kitchen', '2026-11-05')).toBe('Kitchen · 3 of 6 done');
    const jul = cycle(t, '2026-07-01', '2026-07-31', { status: 'done', completedAt: '2026-07-12T10:00:00.000Z', completedOn: '2026-07-12' });
    expect(deepDetails(t, [jul], '2026-11-01', 'Kitchen', '2026-11-05')).toBe('Kitchen · Last done in July');
    expect(deepDetails(t, [], '2026-11-01', 'Kitchen', '2026-11-05')).toBe('Kitchen · Monthly');
  });
  it('waiting is relative to the cadence', () => {
    const monthly = fridge({ activeSince: '2026-08-15' });
    const yearly = fridge({ cadence: 'yearly', activeSince: '2026-08-15' });
    expect(waited(monthly, [], '2026-10-15')).toBeGreaterThan(waited(yearly, [], '2026-10-15'));
  });
  it('the form note is calm', () => {
    const text = deepPreviewText({ cadence: 'monthly', timingMode: 'every', timingValue: null });
    expect(text).toBe('Shows every month as one task. Check off what you get to, then call it done. Anything you miss goes to the top next month.');
    expect(text).not.toMatch(/overdue|late|fail|missed|due soon|priority/i);
  });
});
