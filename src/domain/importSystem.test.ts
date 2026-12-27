import { describe, expect, it } from 'vitest';
import { kindFromText, newSteps, parseDate, parseSystem, parseWhen, reviewTasks, rowDetail, systemPrompt } from './importSystem';
import { scheduleLabel } from './tasks';

const AREAS = ['Kitchen', 'Entry & Mudroom', 'Whole House'];

describe('parseSystem', () => {
  it('reads routines and tasks, ignoring chatter, fences and bold', () => {
    const p = parseSystem(
      `Here you go!
\`\`\`
# Opening
- Open the blinds
1. Start the coffee

## **Closing routine**
* Lock up

# Clean the fridge
**Area:** Kitchen
- When: Weekly, Wednesday
Notes: Check dates.
Wipe the shelves.
\`\`\`
# Let me know what you think`,
      AREAS,
    );
    expect(p.opening).toEqual(['Open the blinds', 'Start the coffee']);
    expect(p.closing).toEqual(['Lock up']);
    expect(p.tasks).toEqual([
      { name: 'Clean the fridge', area: 'Kitchen', when: 'Weekly, Wednesday', notes: 'Check dates.\nWipe the shelves.' },
    ]);
  });

  it('uses a heading that names a part of the house as a group', () => {
    const p = parseSystem('# Kitchen\n## Descale the kettle\nWhen: Monthly', AREAS);
    expect(p.tasks).toEqual([{ name: 'Descale the kettle', area: 'Kitchen', when: 'Monthly', notes: '' }]);
  });

  it('finds nothing in plain text and caps a huge paste', () => {
    expect(parseSystem('just words', AREAS).tasks).toEqual([]);
    const big = parseSystem(Array.from({ length: 201 }, (_, i) => `# T${i}`).join('\n'), AREAS);
    expect(big.tasks).toHaveLength(200);
    expect(big.tooMany).toBe(true);
  });
});

describe('parseWhen', () => {
  it.each([
    ['Daily', 'Every day'],
    ['Daily, weekdays', 'Weekdays'],
    ['Daily, weekends', 'Weekends'],
    ['Weekly', 'Once every week'],
    ['Weekly, Wednesday', 'Wednesdays'],
    ['Every Tue', 'Tuesdays'],
    ['Monthly', 'Once every month'],
    ['Monthly, 15', '15th of the month'],
    ['Monthly, 1st', '1st of the month'],
    ['Monthly, last day', 'Last day of the month'],
    ['Seasonal', 'Once every season'],
    ['Seasonal, Fall', 'Every Fall'],
    ['Yearly', 'Once every year'],
    ['Yearly, October', 'Every October'],
    ['Every May', 'Every May'],
  ])('%s', (text, label) => {
    const { timing, exact } = parseWhen(text);
    expect(scheduleLabel(timing)).toBe(label);
    expect(exact).toBe(true);
  });

  it.each([
    ['Every other week', 'Once every week'],
    ['Biweekly', 'Once every week'],
    ['Every 3 months', 'Once every month'],
    ['Quarterly', 'Once every season'],
    ['Weekly, Monday and Thursday', 'Mondays'],
    ['Monthly, first Monday', 'Once every month'],
    ['Monthly, 30', 'Last day of the month'],
    ['', 'Once every week'],
    ['whenever', 'Once every week'],
  ])('flags "%s" as a guess', (text, label) => {
    const { timing, exact } = parseWhen(text);
    expect(scheduleLabel(timing)).toBe(label);
    expect(exact).toBe(false);
  });
});

describe('reviewTasks', () => {
  const task = (name: string, area: string) => ({ name, area, when: 'Weekly', notes: '' });

  it('matches areas loosely, flags unknown ones and marks duplicates within an area', () => {
    const rows = reviewTasks(
      [task('Sweep', 'entry and mudroom'), task('sweep', 'Kitchen'), task('Dust', 'Attic'), task('Dust', 'Whole House')],
      AREAS,
      [{ name: 'Sweep', area: 'Kitchen' }],
    );
    expect(rows.map((r) => [r.area, r.duplicate, r.flags.length])).toEqual([
      ['Entry & Mudroom', false, 0],
      ['Kitchen', true, 0],
      ['Whole House', false, 1],
      ['Whole House', true, 0],
    ]);
  });
});

it('newSteps drops steps already there and repeats', () => {
  expect(newSteps(['Lock up', 'Lights off', 'lights off'], ['lock up'])).toEqual(['Lights off']);
});

it('the prompt’s own example can be imported', () => {
  const p = parseSystem(systemPrompt(AREAS), AREAS);
  expect(p.opening).toHaveLength(2);
  expect(p.tasks[0].name).toBe('Task name');
});

describe('deep cleaning and one-off tasks', () => {
  const T = '2026-12-27';
  const paste = `# Deep clean the fridge
Type: Deep cleaning
Area: Kitchen
When: Monthly
Checklist:
- Wipe the shelves
- [ ] Vacuum the coils
* **Toss old sauces**
Notes: Unplug it first.

# Drop off the donations
Type: One-off
Date: January 15, 2027

# Sweep
Area: Kitchen
When: Weekly`;

  it('reads the type, checklist and date', () => {
    const p = parseSystem(paste, AREAS);
    expect(p.tasks[0]).toMatchObject({
      type: 'Deep cleaning',
      checklist: ['Wipe the shelves', 'Vacuum the coils', 'Toss old sauces'],
      notes: 'Unplug it first.',
      when: 'Monthly',
    });
    expect(p.tasks[1]).toMatchObject({ type: 'One-off', date: 'January 15, 2027' });
    expect(p.tasks[2].checklist).toBeUndefined();
  });

  it('turns them into deep, one-off and regular rows', () => {
    const rows = reviewTasks(parseSystem(paste, AREAS).tasks, AREAS, [], T);
    expect(rows.map((r) => [r.kind, r.area, r.date, r.checklist.length, r.flags])).toEqual([
      ['deep', 'Kitchen', null, 3, []],
      ['oneOff', '', '2027-01-15', 0, []],
      ['regular', 'Kitchen', null, 0, []],
    ]);
    expect(rowDetail(rows[0], T, scheduleLabel)).toBe('Kitchen · Deep cleaning · Once every month · 3 items');
    expect(rowDetail(rows[1], T, scheduleLabel)).toBe('One-off · Friday, January 15');
  });

  it('keeps deep cleaning monthly or less often, and needs a checklist', () => {
    const rows = reviewTasks(
      parseSystem('# A\nType: Deep\nArea: Kitchen\nWhen: Weekly\nChecklist: One; Two\n# B\nType: Deep cleaning\nArea: Kitchen\nWhen: Yearly', AREAS).tasks,
      AREAS,
      [],
      T,
    );
    expect(rows[0]).toMatchObject({ kind: 'deep', checklist: ['One', 'Two'], timing: { cadence: 'monthly' } });
    expect(rows[0].flags).toHaveLength(1);
    expect(rows[1]).toMatchObject({ kind: 'regular', timing: { cadence: 'yearly' } });
    expect(rows[1].flags).toEqual(['No checklist given, so it is a regular task']);
  });

  it('guesses the kind from a checklist or a date alone', () => {
    expect(kindFromText({ checklist: ['x'] })).toBe('deep');
    expect(kindFromText({ date: 'Jan 3' })).toBe('oneOff');
    expect(kindFromText({ type: 'One time' })).toBe('oneOff');
    expect(kindFromText({ type: 'Regular' })).toBe('regular');
  });

  it.each([
    ['2027-03-04', '2027-03-04'],
    ['March 4', '2027-03-04'],
    ['Dec 30', '2026-12-30'],
    ['January 2nd', '2027-01-02'],
    ['1/15/2027', '2027-01-15'],
    ['Today', T],
    ['tomorrow', '2026-12-28'],
    ['February 30', null],
    ['someday', null],
  ])('parseDate "%s"', (text, day) => {
    expect(parseDate(text, T)).toBe(day);
  });

  it('sets a one-off with no day, or a past day, for today and says so', () => {
    const rows = reviewTasks(
      parseSystem('# A\nType: One-off\n# B\nType: One-off\nDate: 2026-11-01\n# C\nType: One-off\nWhen: Tomorrow', AREAS).tasks,
      AREAS,
      [{ name: 'c', area: '' }],
      T,
    );
    expect(rows.map((r) => [r.date, r.flags.length, r.duplicate])).toEqual([
      [T, 1, false],
      [T, 1, false],
      ['2026-12-28', 0, true],
    ]);
  });

  it('the prompt’s examples come through as all three kinds', () => {
    const rows = reviewTasks(parseSystem(systemPrompt(AREAS), AREAS).tasks, AREAS, [], T);
    expect(rows.map((r) => r.kind)).toEqual(['regular', 'deep', 'oneOff']);
    expect(rows.every((r) => r.flags.length === 0)).toBe(true);
  });
});
