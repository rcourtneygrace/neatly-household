import { db, nowISO } from './db';

/**
 * Settings → Clear entire system: takes away every task, the Opening and Closing steps, and all check-off history,
 * so a system can be tried from scratch. Records, settings, seasons and days off stay.
 *
 * Rows are deleted by id, not with clear(), so a shared household's other phones are cleared too (see outbox.ts).
 */
export async function clearSystem(): Promise<void> {
  await db.transaction('rw', db.tasks, db.occurrences, db.dayLogs, db.routines, async () => {
    for (const table of [db.tasks, db.occurrences, db.dayLogs]) {
      await db.table(table.name).bulkDelete(await table.toCollection().primaryKeys());
    }
    const updatedAt = nowISO();
    for (const r of await db.routines.toArray()) await db.routines.update(r.id, { steps: [], updatedAt });
  });
}
