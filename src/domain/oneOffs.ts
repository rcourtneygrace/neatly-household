import type { Task } from '../data/types';
import { addDays, daysBetween, fromDay, type Day } from './dates';
import { RULES } from './kinds';

/**
 * Where a one-off shows, by calendar days from today to its date (build plan 4.2):
 * more than 7 days away, Plan only; 3 to 7, Coming Soon; 0 to 2, In Progress with Heads up;
 * past its date and not done, In Progress with Priority. Pure functions, no database.
 */
export type OneOffPlace = 'planOnly' | 'comingSoon' | 'inProgress' | 'priority';

export function oneOffPlace(date: Day, today: Day): OneOffPlace {
  const away = daysBetween(today, date);
  if (away < 0) return 'priority';
  if (away <= RULES.oneOffHeadsUpDays) return 'inProgress';
  if (away <= RULES.oneOffComingSoonDays) return 'comingSoon';
  return 'planOnly';
}

/** Soonest first; same day, by name. */
export function sortOneOffs(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '') || a.name.localeCompare(b.name));
}

/** "October 23" */
function monthDay(day: Day): string {
  return fromDay(day).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
}

/** Plan's one-off list: "Today", "Tomorrow" or "Friday, October 23". */
export function oneOffWhen(date: Day, today: Day): string {
  const away = daysBetween(today, date);
  if (away === 0) return 'Today';
  if (away === 1) return 'Tomorrow';
  return fromDay(date).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}

/** The form's "How this will show up" note (Figma: For today, For later). */
export function howOneOffShows(date: Day, today: Day): string {
  const away = daysBetween(today, date);
  if (away <= 0) return 'Goes on Today right away, just this once. If you don’t get to it, it moves to Priority tomorrow.';
  if (away <= RULES.oneOffHeadsUpDays) return 'Goes on Today right away with a Heads up tag, just this once.';
  const headsUp = monthDay(addDays(date, -RULES.oneOffHeadsUpDays));
  if (away <= RULES.oneOffComingSoonDays) return `Shows in Coming Soon now, then on Today with a Heads up tag from ${headsUp}.`;
  const soon = monthDay(addDays(date, -RULES.oneOffComingSoonDays));
  return `Shows in Coming Soon on ${soon}, then on Today with a Heads up tag from ${headsUp}.`;
}
