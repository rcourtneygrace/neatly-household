import { beforeEach, describe, expect, it } from 'vitest';
import { exportBackup, importBackup } from './backup';
import { clearSystem } from './clearSystem';
import { db, occurrenceId, stamp } from './db';
import { ensureSeeded } from './seed';
import { loadSuggestedTasks } from './suggestedTasks';
import { moveOneOff, removeOneOff, restoreOneOff, saveOneOff } from './tasks';
import { currentHouseholdDay } from './day';
import { isOneOff, isRepeating, kindOf } from '../domain/kinds';

beforeEach(async () => {
  await db.delete();
  await db.open();
  await ensureSeeded();
});

describe('existing data (Step 1)', () => {
  it('tasks saved before the update load as Regular, unchanged', async () => {
    await loadSuggestedTasks();
    const before = await db.tasks.toArray();
    expect(before.length).toBeGreaterThan(0);
    expect(before.every((t) => t.kind === undefined && kindOf(t) === 'regular' && isRepeating(t))).toBe(true);
    // Even one with "deep clean" in its name stays regular
    expect(before.some((t) => /deep clean/i.test(t.name)) ? before.filter((t) => /deep clean/i.test(t.name)).every((t) => kindOf(t) === 'regular') : true).toBe(true);
  });

  it('the database version did not change, so nothing needs converting on update', () => {
    expect(db.verno).toBe(2);
  });
});

describe('one-off tasks', () => {
  it('adds one with a name, day and notes, and no department or cadence to pick', async () => {
    const id = await saveOneOff({ name: '  Call the plumber ', date: '2026-10-23', notes: 'Kitchen pipe' });
    const t = (await db.tasks.get(id))!;
    expect(t).toMatchObject({ kind: 'oneOff', name: 'Call the plumber', date: '2026-10-23', notes: 'Kitchen pipe', departmentId: '' });
    expect(isOneOff(t)).toBe(true);
    // Stored paused so an older copy of the app never treats it as a repeating task
    expect(t.paused).toBe(true);
    expect(t.activeSince).toBe(await currentHouseholdDay());
  });

  it('needs a name and a day', async () => {
    await expect(saveOneOff({ name: ' ', date: '2026-10-23', notes: '' })).rejects.toThrow();
    await expect(saveOneOff({ name: 'Rug', date: '', notes: '' })).rejects.toThrow();
  });

  it('Push to a later date moves its day', async () => {
    const id = await saveOneOff({ name: 'Rug', date: '2026-10-23', notes: '' });
    await moveOneOff(id, '2026-11-07');
    expect((await db.tasks.get(id))?.date).toBe('2026-11-07');
  });

  it('removing, then Undo, brings back the same name, date and notes', async () => {
    const id = await saveOneOff({ name: 'Pick up the new rug', date: '2026-11-07', notes: 'Back door' });
    const before = (await db.tasks.get(id))!;
    await removeOneOff(id);
    expect((await db.tasks.get(id))?.deletedAt).toBeTruthy();
    await restoreOneOff(id);
    const after = (await db.tasks.get(id))!;
    expect(after.deletedAt).toBeNull();
    expect({ name: after.name, date: after.date, notes: after.notes }).toEqual({ name: before.name, date: before.date, notes: before.notes });
  });

  it('removing is noted for shared phones', async () => {
    const id = await saveOneOff({ name: 'Rug', date: '2026-11-07', notes: '' });
    await db.syncOutbox.clear();
    await removeOneOff(id);
    expect((await db.syncOutbox.toArray()).some((e) => e.key === `tasks|${id}`)).toBe(true);
  });

  it('survives a backup, and Clear entire system clears it', async () => {
    const id = await saveOneOff({ name: 'Rug', date: '2026-11-07', notes: 'Back door' });
    await db.occurrences.add(stamp({ id: occurrenceId(id, '2026-11-07'), taskId: id, periodStart: '2026-11-07', periodEnd: '2026-11-07', status: 'done' as const }));
    const file = await exportBackup();
    await clearSystem();
    expect(await db.tasks.count()).toBe(0);
    await importBackup(file);
    expect(await db.tasks.get(id)).toMatchObject({ kind: 'oneOff', date: '2026-11-07', notes: 'Back door' });
  });
});
