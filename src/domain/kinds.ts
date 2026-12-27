import type { Cadence, Task, TaskKind } from '../data/types';

/**
 * The three kinds of task, and the adjustable rules for deep cleaning and one-off tasks
 * (build plan "Deep Cleaning + One-off Tasks", approved December 26, 2026). Regular tasks are
 * untouched by anything here.
 */

/** Section 9 defaults, kept in one place so they are easy to change. */
export const RULES = {
  /** A deep cleaning task needs at least this many checklist items */
  minChecklistItems: 1,
  /** Cadences a deep cleaning task can have */
  deepCadences: ['monthly', 'seasonal', 'yearly'] as Cadence[],
  /** "Could use some love" after this many unfinished cycles in a row */
  loveAfterMissed: { monthly: 2, seasonal: 2, yearly: 1 } as Partial<Record<Cadence, number>>,
  /** Suggest a change for a checklist item left undone this many cycles in a row */
  itemNoteAfter: 3,
  /** One-offs: more than this many days away, Plan only */
  oneOffComingSoonDays: 7,
  /** One-offs: this many days away or fewer, In Progress with Heads up */
  oneOffHeadsUpDays: 2,
  /** How long "… is off your list" offers Undo (longer while it has focus) */
  undoMs: 6000,
};

export function kindOf(task: Pick<Task, 'kind'>): TaskKind {
  return task.kind ?? 'regular';
}

export const isOneOff = (task: Pick<Task, 'kind'>) => kindOf(task) === 'oneOff';
export const isDeep = (task: Pick<Task, 'kind'>) => kindOf(task) === 'deep';
/** Regular and deep cleaning tasks: the ones the schedule repeats */
export const isRepeating = (task: Pick<Task, 'kind'>) => !isOneOff(task);
