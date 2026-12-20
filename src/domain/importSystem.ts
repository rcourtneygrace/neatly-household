import type { SeasonName } from '../data/types';
import { LAST_DAY, MONTHS, SEASONS, SEASON_LABEL, WEEKDAYS, dailyTiming, type Timing } from './tasks';

/**
 * Import a system: a whole home plan (tasks, Opening and Closing) from plain labeled text, usually written by
 * an AI from the prompt below, at the end of a chat about how the home runs. Same idea as Menu's batch import. Forgiving: chatter before the first "# ",
 * code fences, **bold** labels and any bullets are fine.
 *
 *   # Opening
 *   - Open the blinds
 *
 *   # Clean the fridge
 *   Area: Kitchen
 *   When: Weekly, Wednesday
 *   Notes: Check the dates on the sauces.
 */

export const MAX_IMPORT = 200;
const MAX_NAME = 80;
const FALLBACK_AREA = 'Whole House';

export interface ImportTask {
  name: string;
  area: string;
  when: string;
  notes: string;
}

export interface ParsedSystem {
  tasks: ImportTask[];
  opening: string[];
  closing: string[];
  /** More than MAX_IMPORT tasks were pasted; only the first MAX_IMPORT are kept. */
  tooMany: boolean;
}

const HEADING = /^#{1,4}\s+(.+)$/;
const LABEL = /^(area|department|room|when|schedule|how often|notes?)\s*:\s*(.*)$/i;
const BULLET = /^(?:[•·\-–—*▪◦]|\d+[.)])\s+(.*)$/;
const ROUTINE = /^(opening|closing)(?: (?:routine|steps|checklist|list))?:?$/i;

const unbold = (s: string) => s.replace(/\*\*|__/g, '').trim();
const unbullet = (s: string) => BULLET.exec(s)?.[1] ?? s;

/** Compares names ignoring case, spacing and "&" / "and". */
export const nameKey = (s: string) => s.trim().toLowerCase().replace(/&/g, 'and').replace(/\s+/g, ' ');

/** `areas`: the household's parts of the house. A heading that only names one groups the tasks under it. */
export function parseSystem(text: string, areas: string[]): ParsedSystem {
  const tasks: ImportTask[] = [];
  const routines = { opening: [] as string[], closing: [] as string[] };
  let current: ImportTask | 'opening' | 'closing' | null = null;
  let groupArea = '';
  let fenced = false;

  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    if (line.startsWith('```')) {
      if (fenced && (tasks.length || routines.opening.length || routines.closing.length)) break; // the rest is chatter
      fenced = !fenced;
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      const name = unbold(heading[1]).slice(0, MAX_NAME);
      const routine = ROUTINE.exec(name);
      const area = areas.find((a) => nameKey(a) === nameKey(name));
      if (routine) current = routine[1].toLowerCase() as 'opening' | 'closing';
      else if (area) {
        groupArea = area;
        current = null;
      } else if (!name || /^tasks:?$/i.test(name)) current = null;
      else {
        current = { name, area: groupArea, when: '', notes: '' };
        tasks.push(current);
      }
      continue;
    }
    if (!line || !current) continue;
    if (typeof current === 'string') {
      const step = unbold(unbullet(line));
      if (step) routines[current].push(step);
      continue;
    }
    const label = LABEL.exec(unbold(unbullet(line)));
    const key = label?.[1].toLowerCase();
    if (label && (key === 'area' || key === 'department' || key === 'room')) current.area = label[2].trim();
    else if (label && !key!.startsWith('note')) current.when = label[2].trim();
    else {
      const note = label ? label[2].trim() : unbold(line);
      if (note) current.notes += (current.notes ? '\n' : '') + note;
    }
  }
  return { tasks: tasks.slice(0, MAX_IMPORT), ...routines, tooMany: tasks.length > MAX_IMPORT };
}

const EVERY = { weekly: 'weekly', monthly: 'monthly', seasonal: 'seasonal', yearly: 'yearly' } as const;

/**
 * Reads "Weekly, Wednesday", "Every October", "Monthly, 15th"…
 * `exact` is false when it had to guess, or the app can't do that schedule (every other week, two set days).
 */
export function parseWhen(text: string): { timing: Timing; exact: boolean } {
  const s = text.toLowerCase();
  const every = (cadence: keyof typeof EVERY, exact: boolean) => ({
    timing: { cadence, timingMode: 'every', timingValue: null } as Timing,
    exact,
  });
  const set = (cadence: keyof typeof EVERY, timingValue: Timing['timingValue'], exact: boolean) => ({
    timing: { cadence, timingMode: 'specific', timingValue } as Timing,
    exact,
  });

  // Schedules the app has no match for; the closest one is used and flagged.
  const odd =
    /\b(other|twice|bi-?weekly|bi-?monthly|semi-?\w+|fortnight\w*|quarterly|(two|three|four|five|six) (times|weeks|months|years)|\d+ ?(x|times|days|weeks|months|years))\b/.test(s);

  if (/\bweekdays?\b/.test(s)) return { timing: dailyTiming('weekdays'), exact: !odd };
  if (/\bweekends?\b/.test(s)) return { timing: dailyTiming('weekends'), exact: !odd };

  const days = WEEKDAYS.flatMap((d, i) => (new RegExp(`\\b${d.slice(0, 3).toLowerCase()}(${d.slice(3).toLowerCase()}|s|rs|urs|nes)?s?\\b`).test(s) ? [i] : []));
  const months = MONTHS.flatMap((m, i) => (new RegExp(`\\b(${m.toLowerCase()}|${m.slice(0, 3).toLowerCase()}|${m.slice(0, 4).toLowerCase()})\\b`).test(s) ? [i] : []));
  const seasons = SEASONS.filter((x) => new RegExp(`\\b${x}s?\\b`).test(s) || (x === 'fall' && /\bautumn\b/.test(s))) as SeasonName[];

  const yearly = /\b(yearly|annual(ly)?|years?)\b/.test(s);
  const monthly = /\b(bi-?)?month(ly|s)?\b/.test(s);
  const seasonal = /\b(seasonal(ly)?|seasons?|quarterly)\b/.test(s);
  const weekly = /\b(bi-?)?week(ly|s)?\b|\bfortnight/.test(s);
  const daily = /\b(daily|days?|nightly|night)\b/.test(s);

  if (seasonal || (seasons.length && !monthly && !weekly))
    return seasons.length ? set('seasonal', [seasons[0]], !odd && seasons.length === 1) : every('seasonal', !odd);
  if (yearly || (months.length && !monthly && !weekly))
    return months.length ? set('yearly', months[0], !odd && months.length === 1) : every('yearly', !odd);
  if (monthly) {
    if (odd) return every('monthly', false);
    if (/\blast day\b/.test(s)) return set('monthly', LAST_DAY, true);
    if (days.length) return every('monthly', false); // "first Monday"
    if (/\bfirst\b/.test(s)) return set('monthly', 1, true);
    const n = Number(/\b(\d{1,2})(st|nd|rd|th)?\b/.exec(s)?.[1] ?? 0);
    if (n >= 1 && n <= 28) return set('monthly', n, true);
    if (n >= 29 && n <= 31) return set('monthly', LAST_DAY, n === 31);
    return every('monthly', true);
  }
  if (days.length) return set('weekly', [days[0]], !odd && days.length === 1);
  if (weekly) return every('weekly', !odd);
  if (daily && !odd) return { timing: dailyTiming('every'), exact: true };
  return every('weekly', false);
}

export interface ImportRow {
  name: string;
  area: string;
  notes: string;
  timing: Timing;
  /** The same name in the same part of the house is already on the plan, or earlier in the paste. */
  duplicate: boolean;
  /** Things to look at: a guessed schedule or part of the house. */
  flags: string[];
}

/** Lines the pasted tasks up against the household's parts of the house and the tasks already on the plan. */
export function reviewTasks(tasks: ImportTask[], areas: string[], existing: { name: string; area: string }[]): ImportRow[] {
  const key = (t: { name: string; area: string }) => `${nameKey(t.area)}|${nameKey(t.name)}`;
  const seen = new Set(existing.map(key));
  return tasks.map((t) => {
    const flags: string[] = [];
    let area = areas.find((a) => nameKey(a) === nameKey(t.area));
    if (!area) {
      area = areas.includes(FALLBACK_AREA) ? FALLBACK_AREA : (areas[0] ?? FALLBACK_AREA);
      flags.push(t.area ? `No part of the house called “${t.area}”, so it goes in ${area}` : `No part of the house given, so it goes in ${area}`);
    }
    const { timing, exact } = parseWhen(t.when);
    if (!exact) flags.push(t.when ? `“${t.when}” became the closest schedule` : 'No schedule given, so it is once a week');
    const row = { name: t.name, area, notes: t.notes, timing };
    const duplicate = seen.has(key(row));
    seen.add(key(row));
    return { ...row, duplicate, flags };
  });
}

/** The steps not in the routine yet, without repeats. */
export function newSteps(steps: string[], existing: string[]): string[] {
  const seen = new Set(existing.map(nameKey));
  return steps.filter((s) => !seen.has(nameKey(s)) && seen.add(nameKey(s)));
}

/** The last message of a chat with an AI: it turns the system they worked out together into the import format. */
export function systemPrompt(areas: string[]): string {
  return `Okay, take the home system we just worked out and format it so I can batch import it into my home management app, Household by Tidy Folk. Include the entire system in one list: every task for every part of the house, plus the opening (morning) and closing (evening) routines. Don't add new tasks or leave any out. If we haven't worked out a system in this chat yet, ask me for it first.

Give me the answer in exactly this format and nothing else:

# Opening
- First step of the morning routine
- Second step

# Closing
- First step of the evening routine
- Second step

# Task name
Area: Kitchen
When: Weekly, Wednesday
Notes: Anything helpful to remember.

Rules:
- Start every task with "# " and its name. Put a blank line between tasks.
- Area must be one of: ${areas.join(', ')}.
- When must be one of these, with only one day, season or month:
  Daily / Daily, weekdays / Daily, weekends
  Weekly / Weekly, Wednesday
  Monthly / Monthly, 15 (a day from 1 to 28) / Monthly, last day
  Seasonal / Seasonal, ${SEASON_LABEL.fall} (${SEASONS.map((s) => SEASON_LABEL[s]).join(', ')})
  Yearly / Yearly, October
- Leave off the day, season or month when it can be done any time.
- If something in our system doesn't fit one of those, use the closest one and put the real schedule in Notes.
- If a task happens on more than one set day, write one task for each day, with the day in its name.
- The Notes line is optional. Opening and Closing are optional, and their steps shouldn't be repeated as tasks.
- If there are more than ${MAX_IMPORT} tasks, stop at ${MAX_IMPORT} and I'll ask for the rest. Don't add any other text before or after, so I can paste it straight in.`;
}
