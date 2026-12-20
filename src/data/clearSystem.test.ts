import { beforeEach, expect, it } from 'vitest';
import { exportBackup, importBackup } from './backup';
import { clearSystem } from './clearSystem';
import { dayLogId, db, occurrenceId, stamp } from './db';
import { loadSampleRecords } from './sampleRecords';
import { ensureSeeded } from './seed';
import { loadSuggestedTasks } from './suggestedTasks';

beforeEach(async () => {
  await db.delete();
  await db.open();
  await ensureSeeded();
  await loadSuggestedTasks();
  await loadSampleRecords();
  const task = (await db.tasks.toCollection().first())!;
  await db.occurrences.add(
    stamp({ id: occurrenceId(task.id, '2026-12-19'), taskId: task.id, periodStart: '2026-12-19', periodEnd: '2026-12-19', status: 'done' as const }),
  );
  await db.dayLogs.add(
    stamp({ id: dayLogId('2026-12-19'), date: '2026-12-19', openingStatus: 'done' as const, closingStatus: 'open' as const, tasksPlanned: 1, tasksCompleted: 1 }),
  );
});

const counts = async () => ({
  tasks: await db.tasks.count(),
  occurrences: await db.occurrences.count(),
  dayLogs: await db.dayLogs.count(),
  steps: (await db.routines.toArray()).reduce((n, r) => n + r.steps.length, 0),
});

it('clears tasks, steps and history, and keeps records, departments and the household', async () => {
  const kept = [await db.records.count(), await db.departments.count(), await db.household.toArray()];
  await clearSystem();
  expect(await counts()).toEqual({ tasks: 0, occurrences: 0, dayLogs: 0, steps: 0 });
  expect([await db.records.count(), await db.departments.count(), await db.household.toArray()]).toEqual(kept);
  expect(kept[0]).toBeGreaterThan(0);
});

it('notes every removed row, so a shared household clears on the other phones', async () => {
  const ids = await db.tasks.toCollection().primaryKeys();
  await db.syncOutbox.clear();
  await clearSystem();
  const noted = new Set((await db.syncOutbox.toArray()).map((e) => e.key));
  expect(ids.every((id) => noted.has(`tasks|${id}`))).toBe(true);
  expect(noted.has('dayLogs|day|2026-12-19')).toBe(true);
});

it('a backup brings everything back', async () => {
  const before = await counts();
  const file = await exportBackup();
  await clearSystem();
  await importBackup(file);
  expect(await counts()).toEqual(before);
});
