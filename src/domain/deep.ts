import type { Cadence, ChecklistItem, Occurrence, SeasonName, Task } from '../data/types';
import { LAST_DAY, MONTHS, SEASON_LABEL, type Timing } from './tasks';
import { daysBetween, fromDay, type Day } from './dates';

/**
 * Deep cleaning tasks (build plan section 3): a monthly, seasonal or yearly task with a checklist
 * inside. Counts as one task and never moves to Priority. Pure functions, no database.
 */

const CYCLE: Partial<Record<Cadence, string>> = { monthly: 'month', seasonal: 'season', yearly: 'year' };

/** The form's "How this will show up" note for a deep cleaning task (Figma 67:2). */
export function deepPreviewText(t: Timing): string {
  const cycle = CYCLE[t.cadence] ?? 'month';
  const after = `Check off what you get to, then call it done. Anything you miss goes to the top next ${cycle}.`;
  const v = t.timingValue;
  if (t.timingMode === 'every' || v === null) return `Shows every ${cycle} as one task. ${after}`;
  switch (t.cadence) {
    case 'monthly':
      return `Shows as one task with a Heads up tag on the ${v === LAST_DAY ? 'last day' : ordinal(v as number)} of every month. ${after}`;
    case 'seasonal':
      return `Shows as one task every ${(v as SeasonName[]).map((s) => SEASON_LABEL[s]).join(' and ')}. ${after}`;
    case 'yearly':
      return `Shows as one task every ${MONTHS[v as number]}. ${after}`;
    default:
      return `Shows every ${cycle} as one task. ${after}`;
  }
}

function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${s}`;
}

/* ---------- Cycles, checklist order and "what's been waiting" ---------- */

const CYCLE_DAYS: Partial<Record<Cadence, number>> = { monthly: 30, seasonal: 91, yearly: 365 };

/** The person's checklist in their own order. */
export function checklistOf(task: Task): ChecklistItem[] {
  return task.checklist ?? [];
}

/**
 * The checklist order for the cycle that starts on `cycleKey` (build plan 3.4). Set once, at the
 * start of the cycle, and stored on that cycle's row; until then it is worked out the same way:
 *  1. Items waiting longest since they were last done go first (never-done items first of all).
 *     Cycles are compared, not times: two items checked in the same cycle are a tie.
 *  2. Ties keep the person's order.
 * Checks in a cycle that was never finished still count (section 9). Items added during this
 * cycle go to the bottom until the next reset.
 */
export function cycleOrder(task: Task, own: Occurrence[], cycleKey: Day): ChecklistItem[] {
  const items = checklistOf(task);
  const byId = new Map(items.map((i) => [i.id, i]));
  const current = own.find((o) => o.periodStart === cycleKey && !o.deletedAt);
  if (current?.order?.length) {
    const kept = current.order.map((id) => byId.get(id)).filter((i): i is ChecklistItem => !!i);
    const seen = new Set(kept.map((i) => i.id));
    return [...kept, ...items.filter((i) => !seen.has(i.id))];
  }
  const lastCycle = new Map<string, Day>();
  for (const o of own) {
    if (o.deletedAt || o.periodStart >= cycleKey) continue;
    for (const id of o.checked ?? []) {
      const was = lastCycle.get(id);
      if (!was || o.periodStart > was) lastCycle.set(id, o.periodStart);
    }
  }
  const position = new Map(items.map((i, n) => [i.id, n]));
  const addedThisCycle = (i: ChecklistItem) => !!i.addedOn && i.addedOn >= cycleKey && !lastCycle.has(i.id);
  return [...items].sort((a, b) => {
    const lateA = addedThisCycle(a) ? 1 : 0;
    const lateB = addedThisCycle(b) ? 1 : 0;
    if (lateA !== lateB) return lateA - lateB;
    const ca = lastCycle.get(a.id) ?? '';
    const cb = lastCycle.get(b.id) ?? '';
    return ca.localeCompare(cb) || position.get(a.id)! - position.get(b.id)!;
  });
}

/** Item ids checked in this cycle (only ones still on the checklist). */
export function checkedIn(task: Task, own: Occurrence[], cycleKey: Day): string[] {
  const ids = new Set(checklistOf(task).map((i) => i.id));
  const current = own.find((o) => o.periodStart === cycleKey && !o.deletedAt);
  return (current?.checked ?? []).filter((id) => ids.has(id));
}

/** The household day the big task was last completed, if ever. */
export function lastDone(own: Occurrence[]): Day | null {
  let last: Day | null = null;
  for (const o of own) {
    if (o.deletedAt || o.status !== 'done' || !o.completedAt) continue;
    const day = o.completedOn ?? o.completedAt.slice(0, 10);
    if (!last || day > last) last = day;
  }
  return last;
}

/**
 * Today's details line (3.7 A): "Kitchen · 3 of 6 done" while items are checked, otherwise
 * "Kitchen · Last done in July", or the cadence if it has never been done ("Kitchen · Monthly").
 */
export function deepDetails(task: Task, own: Occurrence[], cycleKey: Day, department: string, T: Day): string {
  const total = checklistOf(task).length;
  const checked = checkedIn(task, own, cycleKey).length;
  const current = own.find((o) => o.periodStart === cycleKey && !o.deletedAt);
  if (checked > 0 && current?.status !== 'done') return `${department} · ${checked} of ${total} done`;
  const last = lastDone(own);
  if (!last) return `${department} · ${CADENCE_SHORT[task.cadence] ?? ''}`;
  const d = fromDay(last);
  const sameYear = d.getFullYear() === fromDay(T).getFullYear() || daysBetween(last, T) < 300;
  return `${department} · Last done in ${MONTHS[d.getMonth()]}${sameYear ? '' : ` ${d.getFullYear()}`}`;
}

const CADENCE_SHORT: Partial<Record<Cadence, string>> = { monthly: 'Monthly', seasonal: 'Seasonal', yearly: 'Yearly' };

/**
 * How long it has waited, relative to how often it comes up (section 9): days since last done
 * (or since it was added, if never) divided by its cycle length. Bigger waited longer.
 */
export function waited(task: Task, own: Occurrence[], T: Day): number {
  const from = lastDone(own) ?? task.activeSince ?? task.createdAt.slice(0, 10);
  return daysBetween(from, T) / (CYCLE_DAYS[task.cadence] ?? 30);
}
