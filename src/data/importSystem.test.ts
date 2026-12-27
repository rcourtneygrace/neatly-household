import { beforeEach, expect, it } from 'vitest';
import { parseSystem, reviewTasks } from '../domain/importSystem';
import { db } from './db';
import { importSystem } from './importSystem';
import { DEPARTMENTS, ensureSeeded } from './seed';
import { saveRoutineSteps } from './tasks';

beforeEach(async () => {
  await db.delete();
  await db.open();
  await ensureSeeded();
});

const rowsOf = (text: string) => reviewTasks(parseSystem(text, DEPARTMENTS).tasks, DEPARTMENTS, []);

it('adds tasks, and adds new steps after the ones already there', async () => {
  await saveRoutineSteps('opening', ['Open the blinds']);
  await importSystem(rowsOf('# Clean the fridge\nArea: Kitchen\nWhen: Weekly, Wednesday\nNotes: Check dates'), {
    opening: ['open the blinds', 'Start the coffee'],
    closing: [],
  });
  const [task] = await db.tasks.toArray();
  expect(task).toMatchObject({ name: 'Clean the fridge', cadence: 'weekly', timingValue: [3], notes: 'Check dates', paused: false });
  expect(task.activeSince).toBeTruthy();
  expect((await db.departments.get(task.departmentId))?.name).toBe('Kitchen');
  const opening = await db.routines.where('type').equals('opening').first();
  expect(opening?.steps).toEqual([
    { text: 'Open the blinds', order: 0 },
    { text: 'Start the coffee', order: 1 },
  ]);
});

it('adds nothing when something goes wrong', async () => {
  const rows = rowsOf('# A\nArea: Kitchen\n# B\nArea: Kitchen');
  rows[1].area = 'Nowhere';
  await expect(importSystem(rows, { opening: ['Step'], closing: [] })).rejects.toThrow();
  expect(await db.tasks.count()).toBe(0);
});

it('adds deep cleaning tasks with their checklist and one-offs with their day', async () => {
  const rows = reviewTasks(
    parseSystem('# Deep clean the fridge\nType: Deep cleaning\nArea: Kitchen\nWhen: Seasonal\nChecklist:\n- Shelves\n- Coils\n# Donations\nType: One-off\nDate: 2099-01-15', DEPARTMENTS).tasks,
    DEPARTMENTS,
    [],
  );
  await importSystem(rows, { opening: [], closing: [] });
  const all = await db.tasks.toArray();
  const deep = all.find((t) => t.name === 'Deep clean the fridge');
  expect(deep).toMatchObject({ kind: 'deep', cadence: 'seasonal', paused: false });
  expect(deep?.checklist?.map((i) => i.text)).toEqual(['Shelves', 'Coils']);
  expect(new Set(deep?.checklist?.map((i) => i.id)).size).toBe(2);
  const oneOff = all.find((t) => t.name === 'Donations');
  expect(oneOff).toMatchObject({ kind: 'oneOff', date: '2099-01-15', departmentId: '', paused: true });
});
