import { newSteps, type ImportRow } from '../domain/importSystem';
import { currentHouseholdDay } from './day';
import { db, nowISO, stamp } from './db';

/**
 * Import a system: adds the tasks, and adds the new steps to the end of Opening and Closing, all or nothing.
 * Nothing already in Household is changed or removed.
 */
export async function importSystem(rows: ImportRow[], steps: { opening: string[]; closing: string[] }): Promise<void> {
  const today = await currentHouseholdDay();
  await db.transaction('rw', db.tasks, db.departments, db.routines, async () => {
    const departments = (await db.departments.toArray()).filter((d) => d.enabled && !d.deletedAt);
    const idOf = new Map(departments.map((d) => [d.name, d.id]));
    await db.tasks.bulkAdd(
      rows.map(({ name, area, notes, timing }) => {
        const departmentId = idOf.get(area);
        if (!departmentId) throw new Error(`There is no part of the house called ${area}.`);
        return stamp({
          name,
          departmentId,
          notes,
          ...timing,
          steps: [] as string[],
          recordId: null,
          paused: false,
          archived: false,
          activeSince: today,
        });
      }),
    );
    for (const type of ['opening', 'closing'] as const) {
      const routine = await db.routines.where('type').equals(type).first();
      if (!routine) continue;
      const before = [...routine.steps].sort((a, b) => a.order - b.order).map((s) => s.text);
      const added = newSteps(steps[type], before);
      if (!added.length) continue;
      await db.routines.update(routine.id, {
        steps: [...before, ...added].map((text, order) => ({ text, order })),
        updatedAt: nowISO(),
      });
    }
  });
}
