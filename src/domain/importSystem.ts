import type { SeasonName, TaskKind } from '../data/types';
import { addDays, daysBetween, makeDay, toDay, type Day } from './dates';
import { RULES } from './kinds';
import { oneOffWhen } from './oneOffs';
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
 *
 *   # Deep clean the fridge
 *   Type: Deep cleaning
 *   Area: Kitchen
 *   When: Monthly
 *   Checklist:
 *   - Wipe the shelves
 *   - Vacuum the coils
 *
 *   # Drop off the donations
 *   Type: One-off
 *   Date: January 15
 */

export const MAX_IMPORT = 200;
const MAX_NAME = 80;
const FALLBACK_AREA = 'Whole House';

export interface ImportTask {
  name: string;
  area: string;
  when: string;
  notes: string;
  /** What the Type line said, as written */
  type?: string;
  /** A one-off's day, as written */
  date?: string;
  /** A deep cleaning task's checklist items */
  checklist?: string[];
}

export interface ParsedSystem {
  tasks: ImportTask[];
  opening: string[];
  closing: string[];
  /** More than MAX_IMPORT tasks were pasted; only the first MAX_IMPORT are kept. */
  tooMany: boolean;
}

const HEADING = /^#{1,4}\s+(.+)$/;
const LABEL = /^(area|department|room|when|schedule|how often|notes?|type|kind|date|day|checklist|items)\s*:\s*(.*)$/i;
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
  /** After a "Checklist:" line, the lines that follow are its items, until the next label */
  let listing = false;

  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    if (line.startsWith('```')) {
      if (fenced && (tasks.length || routines.opening.length || routines.closing.length)) break; // the rest is chatter
      fenced = !fenced;
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      listing = false;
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
    const value = label?.[2].trim() ?? '';
    if (label) listing = false;
    if (label && (key === 'area' || key === 'department' || key === 'room')) current.area = value;
    else if (key === 'type' || key === 'kind') current.type = value;
    else if (key === 'date' || key === 'day') current.date = value;
    else if (key === 'checklist' || key === 'items') {
      listing = true;
      current.checklist ??= [];
      if (value) current.checklist.push(...value.split(/\s*;\s*/).filter(Boolean));
    } else if (listing) {
      const item = unbold(unbullet(line)).replace(/^\[[ xX]?\]\s*/, '');
      if (item) current.checklist!.push(item);
    } else if (label && !key!.startsWith('note')) current.when = value;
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

/** What kind of task the Type line names; a checklist alone means deep cleaning, a date alone a one-off. */
export function kindFromText(t: Pick<ImportTask, 'type' | 'date' | 'checklist'>): TaskKind {
  const s = (t.type ?? '').toLowerCase();
  if (/\bdeep\b/.test(s)) return 'deep';
  if (/\bone[\s-]?(off|time)\b|\bonce\b|\bsingle\b/.test(s)) return 'oneOff';
  if (s) return 'regular';
  if (t.checklist?.length) return 'deep';
  if (t.date) return 'oneOff';
  return 'regular';
}

/**
 * Reads a one-off's day: "2027-01-15", "January 15", "Jan 15, 2027", "1/15", "today", "tomorrow".
 * With no year, it is the next one from today. null when it can't tell.
 */
export function parseDate(text: string, today: Day): Day | null {
  const s = text.toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g, '$1').trim();
  if (!s) return null;
  if (/\btoday\b/.test(s)) return today;
  if (/\btomorrow\b/.test(s)) return addDays(today, 1);
  const pick = (y: number | null, m: number, d: number): Day | null => {
    if (m < 0 || m > 11 || d < 1 || d > 31) return null;
    const year = y ?? Number(today.slice(0, 4));
    const day = makeDay(year, m, d);
    if (Number(day.slice(8)) !== d) return null; // February 30
    return y === null && day < today ? makeDay(year + 1, m, d) : day;
  };
  const iso = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/.exec(s);
  if (iso) return pick(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  const slash = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(s);
  if (slash) {
    const y = slash[3] ? Number(slash[3].length === 2 ? `20${slash[3]}` : slash[3]) : null;
    return pick(y, Number(slash[1]) - 1, Number(slash[2]));
  }
  const m = MONTHS.findIndex((name) => new RegExp(`\\b(${name.toLowerCase()}|${name.slice(0, 3).toLowerCase()}|${name.slice(0, 4).toLowerCase()})\\.?\\b`).test(s));
  if (m < 0) return null;
  const nums = [...s.matchAll(/\b\d{1,4}\b/g)].map((x) => Number(x[0]));
  const d = nums.find((n) => n >= 1 && n <= 31);
  const y = nums.find((n) => n >= 2000);
  return d ? pick(y ?? null, m, d) : null;
}

export interface ImportRow {
  name: string;
  /** '' for a one-off: it belongs to no part of the house */
  area: string;
  notes: string;
  timing: Timing;
  kind: TaskKind;
  /** Deep cleaning: the checklist items, in order */
  checklist: string[];
  /** One-off: its day */
  date: Day | null;
  /** The same name in the same part of the house is already on the plan, or earlier in the paste. */
  duplicate: boolean;
  /** Things to look at: a guessed schedule or part of the house. */
  flags: string[];
}

/** Lines the pasted tasks up against the household's parts of the house and the tasks already on the plan. */
export function reviewTasks(
  tasks: ImportTask[],
  areas: string[],
  existing: { name: string; area: string }[],
  today: Day = toDay(new Date()),
): ImportRow[] {
  const key = (t: { name: string; area: string }) => `${nameKey(t.area)}|${nameKey(t.name)}`;
  const seen = new Set(existing.map(key));
  return tasks.map((t) => {
    const flags: string[] = [];
    let kind = kindFromText(t);
    const checklist = (t.checklist ?? []).map((i) => i.trim()).filter(Boolean);

    if (kind === 'oneOff') {
      const written = t.date || t.when;
      let date = parseDate(written, today);
      if (!date) {
        date = today;
        flags.push(written ? `Couldn’t read “${written}” as a day, so it is set for today` : 'No day given, so it is set for today');
      } else if (daysBetween(today, date) < 0) {
        date = today;
        flags.push(`“${written}” has passed, so it is set for today`);
      }
      const row = { name: t.name, area: '', notes: t.notes, timing: every('yearly'), kind, checklist: [], date };
      const duplicate = seen.has(key(row));
      seen.add(key(row));
      return { ...row, duplicate, flags };
    }

    if (kind === 'deep' && checklist.length < RULES.minChecklistItems) {
      kind = 'regular';
      flags.push('No checklist given, so it is a regular task');
    }
    let area = areas.find((a) => nameKey(a) === nameKey(t.area));
    if (!area) {
      area = areas.includes(FALLBACK_AREA) ? FALLBACK_AREA : (areas[0] ?? FALLBACK_AREA);
      flags.push(t.area ? `No part of the house called “${t.area}”, so it goes in ${area}` : `No part of the house given, so it goes in ${area}`);
    }
    let { timing, exact } = parseWhen(t.when);
    if (kind === 'deep' && !RULES.deepCadences.includes(timing.cadence)) {
      timing = every('monthly');
      exact = true;
      flags.push(t.when ? `Deep cleaning is monthly, seasonal or yearly, so “${t.when}” became monthly` : 'No schedule given, so it is once a month');
    }
    if (!exact) flags.push(t.when ? `“${t.when}” became the closest schedule` : 'No schedule given, so it is once a week');
    const row = { name: t.name, area, notes: t.notes, timing, kind, checklist: kind === 'deep' ? checklist : [], date: null };
    const duplicate = seen.has(key(row));
    seen.add(key(row));
    return { ...row, duplicate, flags };
  });
}

const every = (cadence: Timing['cadence']): Timing => ({ cadence, timingMode: 'every', timingValue: null });

/** The check list's second line for a row: "Kitchen · Deep cleaning · Once every month · 4 items" */
export function rowDetail(row: ImportRow, today: Day, schedule: (t: Timing) => string): string {
  if (row.kind === 'oneOff') return `One-off · ${oneOffWhen(row.date ?? today, today)}`;
  if (row.kind === 'deep') {
    const n = row.checklist.length;
    return `${row.area} · Deep cleaning · ${schedule(row.timing)} · ${n} ${n === 1 ? 'item' : 'items'}`;
  }
  return `${row.area} · ${schedule(row.timing)}`;
}

/** The steps not in the routine yet, without repeats. */
export function newSteps(steps: string[], existing: string[]): string[] {
  const seen = new Set(existing.map(nameKey));
  return steps.filter((s) => !seen.has(nameKey(s)) && seen.add(nameKey(s)));
}

/** The last message of a chat with an AI: it turns the system they worked out together into the import format. */
export function systemPrompt(areas: string[]): string {
  return `Okay, take the home system we just worked out and format it so I can batch import it into my home management app, Household by Tidy Folk. Include the entire system in one list: every task for every part of the house, any deep cleaning tasks and one-off tasks, plus the opening (morning) and closing (evening) routines. Don't add new tasks or leave any out. If we haven't worked out a system in this chat yet, ask me for it first.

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

# Deep clean the fridge
Type: Deep cleaning
Area: Kitchen
When: Monthly
Checklist:
- Wipe the shelves
- Vacuum the coils
Notes: Anything helpful to remember.

# Drop off the donations
Type: One-off
Date: January 15, 2027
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
- Regular tasks don't need a Type line.
- A deep cleaning task is a bigger job with a checklist of smaller steps that repeats monthly, seasonally or yearly. Give it "Type: Deep cleaning", a When line from the Monthly, Seasonal or Yearly options, and a Checklist with each step on its own line starting with "- ".
- A one-off task happens just once. Give it "Type: One-off" and a Date like January 15, 2027. It has no Area or When line.
- If something in our system doesn't fit one of those, use the closest one and put the real schedule in Notes.
- If a task happens on more than one set day, write one task for each day, with the day in its name.
- The Notes line is optional. Opening and Closing are optional, and their steps shouldn't be repeated as tasks.
- If there are more than ${MAX_IMPORT} tasks, stop at ${MAX_IMPORT} and I'll ask for the rest. Don't add any other text before or after, so I can paste it straight in.`;
}
