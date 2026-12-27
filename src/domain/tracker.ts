import type { Cadence, Occurrence, Task } from '../data/types';
import { addDays, daysBetween, fromDay, type Day } from './dates';
import { isOneOff } from './kinds';
import { instancesAround, occKey, periodFor, type PlanCalendar } from './schedule';
import { SEASON_LABEL, WEEKDAYS, seasonOn } from './tasks';

/**
 * How far along the week, month, season and year are, and how many of their tasks are done:
 * shown at the top of each Build your day step and on the end-of-day screen, so it's easy to see
 * what's left and how much time there is for it.
 */

export type TrackedCadence = Exclude<Cadence, 'daily'>;
export const TRACKED: TrackedCadence[] = ['weekly', 'monthly', 'seasonal', 'yearly'];

export interface PeriodTracker {
  cadence: TrackedCadence;
  /** "This week", "Winter", "This month", "This year" */
  name: string;
  start: Day;
  end: Day;
  /** Days in the whole period */
  totalDays: number;
  /** Days left, counting today */
  daysLeft: number;
  /** The first day of the next period */
  resets: Day;
  done: number;
  total: number;
}

/**
 * Counts each task whose turn falls in this period. Weekly tasks with a set day ("Laundry, Monday")
 * aren't counted: they simply show up on their day. Paused tasks and anything marked
 * Not needed are left out.
 */
export function periodTracker(
  cadence: TrackedCadence,
  tasks: Task[],
  occurrences: Occurrence[],
  T: Day,
  cal: PlanCalendar,
): PeriodTracker {
  const { start, end } = periodFor(cadence, T, cal);
  const status = new Map(occurrences.filter((o) => !o.deletedAt).map((o) => [occKey(o.taskId, o.periodStart), o.status]));
  let done = 0;
  let total = 0;
  for (const task of tasks) {
    if (task.cadence !== cadence || task.paused || task.archived || task.deletedAt || isOneOff(task)) continue;
    const setDay = task.timingMode === 'specific' && task.timingValue !== null;
    if (cadence === 'weekly' && setDay) continue;
    for (const inst of instancesAround(task, T, cal)) {
      if (inst.key < start || inst.key > end) continue;
      const s = status.get(occKey(task.id, inst.key));
      if (s === 'deferred') continue;
      total++;
      if (s === 'done') done++;
    }
  }
  const name =
    cadence === 'weekly'
      ? 'This week'
      : cadence === 'monthly'
        ? 'This month'
        : cadence === 'seasonal'
          ? SEASON_LABEL[seasonOn(fromDay(T), cal.seasonStartDates)]
          : 'This year';
  return {
    cadence,
    name,
    start,
    end,
    totalDays: daysBetween(start, end) + 1,
    daysLeft: daysBetween(T, end) + 1,
    resets: addDays(end, 1),
    done,
    total,
  };
}

export function periodTrackers(tasks: Task[], occurrences: Occurrence[], T: Day, cal: PlanCalendar): Record<TrackedCadence, PeriodTracker> {
  return Object.fromEntries(TRACKED.map((c) => [c, periodTracker(c, tasks, occurrences, T, cal)])) as Record<TrackedCadence, PeriodTracker>;
}

/** "3 days left", "Last day", "5 weeks left" */
export function timeLeftText(p: PeriodTracker): string {
  const d = p.daysLeft;
  if (d <= 1) return 'Last day';
  if (d < 21) return `${d} days left`;
  if (d < 60) return `${Math.round(d / 7)} weeks left`;
  return `${Math.floor(d / 30.4)} months left`;
}

/** "Starts fresh Sunday", "Starts fresh January 1" */
export function resetText(p: PeriodTracker): string {
  const d = fromDay(p.resets);
  if (p.cadence === 'weekly') return `Starts fresh ${p.daysLeft >= 7 ? 'next ' : ''}${WEEKDAYS[d.getDay()]}`;
  return `Starts fresh ${d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}`;
}

/** "2 of 6 done", "All 6 done", "Nothing set for this week" */
export function doneText(p: PeriodTracker): string {
  if (!p.total) return 'Nothing to do';
  if (p.done >= p.total) return p.total === 1 ? 'Done' : `All ${p.total} done`;
  return `${p.done} of ${p.total} done`;
}

/**
 * A gentle pace for what's left, or '' when nothing is: "About 1 a day", "About 2 a day",
 * "About 1 every 3 days", "About 1 every 2 weeks".
 */
export function paceText(p: PeriodTracker): string {
  const left = p.total - p.done;
  if (left <= 0) return '';
  if (left >= p.daysLeft) return `About ${Math.ceil(left / p.daysLeft)} a day`;
  const every = Math.floor(p.daysLeft / left);
  if (every === 1) return 'About 1 a day';
  if (every < 14) return `About 1 every ${every} days`;
  return `About 1 every ${Math.floor(every / 7)} weeks`;
}

/** How much of the period has gone by, 0 to 1 (today counts as gone by) */
export function elapsed(p: PeriodTracker): number {
  return Math.min(1, Math.max(0, (p.totalDays - p.daysLeft + 1) / p.totalDays));
}
