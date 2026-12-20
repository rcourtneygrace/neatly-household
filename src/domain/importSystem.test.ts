import { describe, expect, it } from 'vitest';
import { newSteps, parseSystem, parseWhen, reviewTasks, systemPrompt } from './importSystem';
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
