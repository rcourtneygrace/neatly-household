import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import { ensureSeeded } from './seed';
import { saveTask } from './tasks';
import { setDone, setItemChecked, skipItem } from './today';
import { currentHouseholdDay } from './day';
import type { TodayItem } from '../domain/schedule';

let kitchen: string;
beforeEach(async () => {
  await db.delete();
  await db.open();
  await ensureSeeded();
  kitchen = (await db.departments.where('order').equals(0).first())!.id;
});

const items = ['Empty the shelves', 'Wipe the shelves', 'Wash the drawers', 'Toss expired food', 'Wipe the door seals', 'Vacuum the coils'].map(
  (text, i) => ({ id: `i${i}`, text }),
);
const draft = () => ({
  name: 'Fridge, inside and out',
  departmentId: kitchen,
  notes: 'Do this one before a grocery trip.',
  paused: false,
  cadence: 'monthly' as const,
  timingMode: 'every' as const,
  timingValue: null,
  kind: 'deep' as const,
  checklist: items,
});

async function itemFor(id: string): Promise<TodayItem> {
  const task = (await db.tasks.get(id))!;
  return { task, inst: { key: '2026-10-01', start: '2026-10-01', end: '2026-10-31', due: null }, kind: 'picked', tag: null, done: false, planned: true, priority: false };
}
const occ = (id: string) => db.occurrences.where('[taskId+periodStart]').equals([id, '2026-10-01']).first();
const order = items.map((i) => i.id);

describe('adding and editing deep cleaning tasks (Step 4)', () => {
  it('saves the kind and checklist, in the person\'s order', async () => {
    const id = await saveTask(draft());
    const t = (await db.tasks.get(id))!;
    expect(t.kind).toBe('deep');
    expect(t.checklist?.map((i) => i.text)).toEqual(items.map((i) => i.text));
  });

  it('needs at least one checklist item, and only monthly, seasonal or yearly', async () => {
    await expect(saveTask({ ...draft(), checklist: [{ id: 'x', text: '  ' }] })).rejects.toThrow(/checklist/);
    await expect(saveTask({ ...draft(), cadence: 'weekly' })).rejects.toThrow();
  });

  it('items added later are marked with the day (they go to the bottom this cycle); old ones keep theirs', async () => {
    const id = await saveTask(draft());
    await saveTask({ ...draft(), checklist: [...items, { id: 'new', text: 'Wipe the top' }] }, id);
    const t = (await db.tasks.get(id))!;
    expect(t.checklist?.find((i) => i.id === 'new')?.addedOn).toBe(await currentHouseholdDay());
    expect(t.checklist?.find((i) => i.id === 'i0')?.addedOn).toBeNull();
  });

  it('switching to Regular removes the checklist', async () => {
    const id = await saveTask(draft());
    await saveTask({ ...draft(), kind: 'regular', checklist: [] }, id);
    expect(await db.tasks.get(id)).toMatchObject({ kind: 'regular', checklist: [] });
  });
});

describe('the pop-up and finishing (Step 5)', () => {
  it('checks save on every tap: check 3, come back later, still open with 3 checked', async () => {
    const id = await saveTask(draft());
    const item = await itemFor(id);
    for (const i of ['i0', 'i1', 'i3']) await setItemChecked(item, i, true, order, '2026-10-15');
    db.close();
    await db.open(); // "close the app, reopen"
    const o = (await occ(id))!;
    expect(o.status).toBe('open');
    expect(o.checked).toEqual(['i0', 'i1', 'i3']);
    expect(o.order).toEqual(order);
  });

  it('checking the last item completes the big task', async () => {
    const id = await saveTask(draft());
    const item = await itemFor(id);
    let finished = false;
    for (const i of order) finished = await setItemChecked(item, i, true, order, '2026-10-15');
    expect(finished).toBe(true);
    expect(await occ(id)).toMatchObject({ status: 'done', completedOn: '2026-10-15' });
  });

  it('"Good enough!" with 3 of 6 checked completes it; the other 3 stay recorded as not done', async () => {
    const id = await saveTask(draft());
    const item = await itemFor(id);
    for (const i of ['i0', 'i1', 'i3']) await setItemChecked(item, i, true, order, '2026-10-15');
    await setDone(item, true, '2026-10-15'); // Good enough! and the Today circle do the same
    const o = (await occ(id))!;
    expect(o.status).toBe('done');
    expect(o.checked).toEqual(['i0', 'i1', 'i3']);
  });

  it('can be un-checked the same day; the checks stay', async () => {
    const id = await saveTask(draft());
    const item = await itemFor(id);
    await setItemChecked(item, 'i0', true, order, '2026-10-15');
    await setDone(item, true, '2026-10-15');
    await setDone(item, false, '2026-10-15');
    expect(await occ(id)).toMatchObject({ status: 'open', checked: ['i0'] });
  });

  it('the order is stored once and never changes mid-cycle', async () => {
    const id = await saveTask(draft());
    const item = await itemFor(id);
    await setItemChecked(item, 'i0', true, order, '2026-10-15');
    await setItemChecked(item, 'i1', true, [...order].reverse(), '2026-10-16');
    expect((await occ(id))!.order).toEqual(order);
  });

  it('"Not needed" clears it for this cycle', async () => {
    const id = await saveTask(draft());
    await skipItem(await itemFor(id), null);
    expect(await occ(id)).toMatchObject({ status: 'deferred' });
  });
});
