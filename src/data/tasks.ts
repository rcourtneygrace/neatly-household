import { useLiveQuery } from 'dexie-react-hooks';
import { db, nowISO, stamp } from './db';
import { currentHouseholdDay } from './day';
import type { Department, RoutineTemplate, Task } from './types';
import { cleanTiming, timingIsComplete, type Timing } from '../domain/tasks';
import { isOneOff, isRepeating, RULES } from '../domain/kinds';
import { sortOneOffs } from '../domain/oneOffs';

/* ---------- Reading ---------- */

/** Repeating tasks (regular and deep cleaning): the Plan list. */
export function useTasks(): Task[] | undefined {
  return useLiveQuery(async () => (await db.tasks.toArray()).filter((t) => !t.deletedAt && !t.archived && isRepeating(t)));
}

/** One-off tasks that are not done yet, soonest first. */
export function useOneOffs(): Task[] | undefined {
  return useLiveQuery(async () => {
    const [tasks, done] = await Promise.all([db.tasks.toArray(), db.occurrences.where('status').equals('done').toArray()]);
    const doneKeys = new Set(done.filter((o) => !o.deletedAt).map((o) => `${o.taskId}|${o.periodStart}`));
    return sortOneOffs(tasks.filter((t) => !t.deletedAt && isOneOff(t) && !doneKeys.has(`${t.id}|${t.date}`)));
  });
}

/** undefined while loading, null when it does not exist (or was deleted). */
export function useTask(id: string | undefined): Task | null | undefined {
  return useLiveQuery(async () => {
    if (!id) return null;
    const t = await db.tasks.get(id);
    return t && !t.deletedAt ? t : null;
  }, [id]);
}

export function useDepartments(): Department[] | undefined {
  return useLiveQuery(async () => (await db.departments.orderBy('order').toArray()).filter((d) => d.enabled && !d.deletedAt));
}

export function useRoutine(type: 'opening' | 'closing'): RoutineTemplate | undefined {
  return useLiveQuery(() => db.routines.where('type').equals(type).first(), [type]);
}

export function useRoutines(): { opening?: RoutineTemplate; closing?: RoutineTemplate } | undefined {
  return useLiveQuery(async () => {
    const all = await db.routines.toArray();
    return { opening: all.find((r) => r.type === 'opening'), closing: all.find((r) => r.type === 'closing') };
  });
}

/* ---------- Writing ---------- */

export interface TaskDraft extends Timing {
  name: string;
  departmentId: string;
  notes: string;
  paused: boolean;
  /** Missing: regular */
  kind?: 'regular' | 'deep';
  /** Deep cleaning only, in the person's order */
  checklist?: { id: string; text: string; addedOn?: string | null }[];
}

export async function saveTask(draft: TaskDraft, existingId?: string): Promise<string> {
  const name = draft.name.trim();
  if (!name) throw new Error('A task needs a name.');
  if (!timingIsComplete(draft)) throw new Error('Pick when this task happens.');
  const timing = cleanTiming(draft);
  const deep = draft.kind === 'deep';
  const today = await currentHouseholdDay();
  // Items added to a task that already exists are marked with today: mid-cycle, they go to the bottom
  const known = new Map(((existingId && (await db.tasks.get(existingId))?.checklist) || []).map((i) => [i.id, i]));
  const checklist = deep
    ? (draft.checklist ?? [])
        .map((i) => ({ id: i.id, text: i.text.trim(), addedOn: known.has(i.id) ? (known.get(i.id)!.addedOn ?? null) : existingId ? today : null }))
        .filter((i) => i.text)
    : [];
  if (deep && checklist.length < RULES.minChecklistItems) throw new Error('Add at least one checklist item.');
  if (deep && !RULES.deepCadences.includes(timing.cadence)) throw new Error('Deep cleaning is monthly, seasonal or yearly.');
  const fields = {
    name,
    departmentId: draft.departmentId,
    notes: draft.notes.trim(),
    paused: draft.paused,
    ...timing,
    // Regular rows saved before deep cleaning existed keep no kind at all
    ...(deep ? { kind: 'deep' as const, checklist } : draft.kind === 'regular' ? { kind: 'regular' as const, checklist: [] } : {}),
  };
  if (existingId) {
    const before = await db.tasks.get(existingId);
    // Resuming a paused task, or changing when it happens, starts it fresh: nothing earlier is carried over.
    const fresh =
      (before?.paused && !draft.paused) ||
      before?.cadence !== timing.cadence ||
      before?.timingMode !== timing.timingMode ||
      JSON.stringify(before?.timingValue) !== JSON.stringify(timing.timingValue);
    await db.tasks.update(existingId, { ...fields, ...(fresh ? { activeSince: today } : {}), updatedAt: nowISO() });
    return existingId;
  }
  const row = stamp({ ...fields, steps: [] as string[], recordId: null, archived: false, activeSince: today });
  await db.tasks.add(row);
  return row.id;
}

/** Soft delete (kept for sync) and drop any occurrences that were not done yet. */
export async function deleteTask(id: string): Promise<void> {
  await db.transaction('rw', db.tasks, db.occurrences, async () => {
    const now = nowISO();
    await db.tasks.update(id, { deletedAt: now, updatedAt: now });
    const open = await db.occurrences.where('taskId').equals(id).filter((o) => o.status !== 'done').toArray();
    await db.occurrences.bulkDelete(open.map((o) => o.id));
  });
}

/* ---------- One-off tasks ---------- */

export interface OneOffDraft {
  name: string;
  date: string;
  notes: string;
}

/**
 * Add or edit a one-off. It has no department or cadence of its own; the repeating fields are
 * filled with neutral values, and it is stored paused so an older copy of the app (on a phone
 * that hasn't updated yet) never schedules it as a repeating task.
 */
export async function saveOneOff(draft: OneOffDraft, existingId?: string): Promise<string> {
  const name = draft.name.trim();
  if (!name) throw new Error('A task needs a name.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) throw new Error('Pick a day for this task.');
  const fields = { name, date: draft.date, notes: draft.notes.trim() };
  if (existingId) {
    await db.tasks.update(existingId, { ...fields, updatedAt: nowISO() });
    return existingId;
  }
  const row = stamp({
    kind: 'oneOff' as const,
    ...fields,
    departmentId: '',
    cadence: 'yearly' as const,
    timingMode: 'every' as const,
    timingValue: null,
    steps: [] as string[],
    recordId: null,
    paused: true,
    archived: false,
    activeSince: await currentHouseholdDay(),
  });
  await db.tasks.add(row);
  return row.id;
}

/** "Push to a later date" for a one-off: it simply moves to the new day. */
export async function moveOneOff(id: string, date: string): Promise<void> {
  await db.tasks.update(id, { date, updatedAt: nowISO() });
}

/** "No longer needed" or the trash can: gone for good (kept as a deleted row so shared phones hear of it). */
export async function removeOneOff(id: string): Promise<void> {
  await deleteTask(id);
}

/** Undo for a removed one-off. */
export async function restoreOneOff(id: string): Promise<void> {
  await db.tasks.update(id, { deletedAt: null, updatedAt: nowISO() });
}

export async function saveRoutineSteps(type: 'opening' | 'closing', steps: string[]): Promise<void> {
  const routine = await db.routines.where('type').equals(type).first();
  if (!routine) return;
  const clean = steps.map((s) => s.trim()).filter(Boolean);
  await db.routines.update(routine.id, {
    steps: clean.map((text, order) => ({ text, order })),
    updatedAt: nowISO(),
  });
}
