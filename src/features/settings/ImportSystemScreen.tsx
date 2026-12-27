import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon, PrimaryButton } from '../../ui';
import { goBack } from '../../ui/goBack';
import { importSystem } from '../../data/importSystem';
import { useDepartments, useOneOffs, useRoutines, useTasks } from '../../data/tasks';
import { useHouseholdDay } from '../../data/day';
import { toDay } from '../../domain/dates';
import { useNow } from '../../ui/useNow';
import { MAX_IMPORT, newSteps, parseSystem, reviewTasks, rowDetail, systemPrompt } from '../../domain/importSystem';
import { scheduleLabel, stepCountLabel, taskCountLabel } from '../../domain/tasks';
import '../records/record-form.css';
import '../plan/plan.css';
import './settings.css';
import './import-system.css';

const ROUTINES = ['opening', 'closing'] as const;
const ROUTINE_LABEL = { opening: 'Opening', closing: 'Closing' };

/**
 * Settings → Import a system: talk it through with an AI, send it the copied prompt to format the whole system,
 * paste back the answer, check it, import it.
 * Tasks already on the plan start left out. Nothing already in Household is changed.
 */
export function ImportSystemScreen() {
  const navigate = useNavigate();
  const departments = useDepartments();
  const tasks = useTasks();
  const oneOffs = useOneOffs();
  const now = useNow();
  const today = useHouseholdDay(now) ?? toDay(now);
  const routines = useRoutines();
  const [step, setStep] = useState<'paste' | 'check' | 'done'>('paste');
  const [text, setText] = useState('');
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null);
  /** Rows tapped on or off in the check step; anything not here keeps its starting state. */
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState('');

  const areas = useMemo(() => (departments ?? []).map((d) => d.name), [departments]);
  const parsed = useMemo(() => parseSystem(text, areas), [text, areas]);
  const rows = useMemo(() => {
    const areaOf = new Map((departments ?? []).map((d) => [d.id, d.name]));
    const existing = [
      ...(tasks ?? []).map((t) => ({ name: t.name, area: areaOf.get(t.departmentId) ?? '' })),
      ...(oneOffs ?? []).map((t) => ({ name: t.name, area: '' })),
    ];
    return reviewTasks(parsed.tasks, areas, existing, today);
  }, [parsed, areas, departments, tasks, oneOffs, today]);

  if (!departments || !tasks || !oneOffs || !routines) return null;

  const added = {
    opening: newSteps(parsed.opening, (routines.opening?.steps ?? []).map((s) => s.text)),
    closing: newSteps(parsed.closing, (routines.closing?.steps ?? []).map((s) => s.text)),
  };
  const isOn = (key: string, start = true) => picked[key] ?? start;
  const toggle = (key: string, on: boolean) => setPicked((p) => ({ ...p, [key]: !on }));
  const chosen = rows.filter((r, i) => isOn(`task-${i}`, !r.duplicate));
  const steps = {
    opening: isOn('opening') ? added.opening : [],
    closing: isOn('closing') ? added.closing : [],
  };
  const summary = (taskCount: number, stepCount: number) =>
    [taskCount && taskCountLabel(taskCount), stepCount && stepCountLabel(stepCount)].filter(Boolean).join(' and ');
  const found = summary(parsed.tasks.length, parsed.opening.length + parsed.closing.length);
  const importing = summary(chosen.length, steps.opening.length + steps.closing.length);
  const prompt = systemPrompt(areas);

  const changeText = (next: string) => {
    setText(next);
    setPicked({});
  };
  const go = (next: typeof step) => {
    setStep(next);
    setError('');
    window.scrollTo(0, 0);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied('yes');
    } catch {
      setCopied('failed');
    }
  };
  const paste = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip.trim()) changeText(clip);
    } catch {
      // The browser said no; typing or long-press paste still works.
    }
  };
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      await importSystem(chosen, steps);
      setResult(importing);
      go('done');
    } catch {
      setError('The import did not work, and nothing was added. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const title = { paste: 'Import a system', check: 'Check your system', done: 'All set' }[step];
  return (
    <main className="pushed">
      <header className="pushed__header">
        <button type="button" className="pushed__back" onClick={() => (step === 'check' ? go('paste') : goBack(navigate, '/settings'))}>
          <Icon name="chevron-left" size={22} label="Back" />
        </button>
        <div>
          <h1 className="pushed__title">{title}</h1>
          {step === 'paste' && <p className="pushed__subtitle">Bring in your entire home plan at once</p>}
        </div>
      </header>

      {step === 'paste' && (
        <div className="import-system">
          <section className="settings__group" aria-labelledby="import-get">
            <h2 id="import-get" className="settings__heading">
              1. Talk it through with your AI
            </h2>
            <p className="settings__hint">
              In Claude or any AI you like, figure out your system and how it works for you: what needs doing in each part
              of the house, how often, and how your days open and close.
            </p>
          </section>

          <section className="settings__group" aria-labelledby="import-copy">
            <h2 id="import-copy" className="settings__heading">
              2. Ask it to format your system
            </h2>
            <p className="settings__hint">
              When you’re happy with it, send this prompt in the same chat. It puts your entire system in a format
              Household can import.
            </p>
            <button type="button" className="outline-button outline-button--wide" onClick={copy}>
              {copied === 'yes' ? 'Copied' : 'Copy prompt'}
            </button>
            {copied === 'failed' && (
              <>
                <p className="settings__hint">Couldn’t copy. Select the prompt below and copy it yourself.</p>
                <textarea
                  className="text-input textarea import-system__text"
                  readOnly
                  value={prompt}
                  aria-label="Prompt"
                  onFocus={(e) => e.currentTarget.select()}
                />
              </>
            )}
          </section>

          <section className="settings__group" aria-labelledby="import-paste">
            <h2 id="import-paste" className="settings__heading">
              3. Paste what it gives you
            </h2>
            <textarea
              className="text-input textarea import-system__text"
              value={text}
              onChange={(e) => changeText(e.target.value)}
              placeholder={'# Opening\n- Open the blinds\n\n# Clean the fridge\nArea: Kitchen\nWhen: Weekly, Wednesday'}
              aria-label="Your system"
              spellCheck={false}
            />
            {!!navigator.clipboard?.readText && (
              <button type="button" className="outline-button outline-button--wide" onClick={paste}>
                Paste
              </button>
            )}
            <p className="settings__hint" aria-live="polite">
              {found
                ? `Found ${found}.`
                : text.trim() && 'Couldn’t find any tasks. Each one needs to start on its own line with “# ” and its name.'}
            </p>
          </section>

          <PrimaryButton compact disabled={!found} onClick={() => go('check')}>
            Check the list
          </PrimaryButton>
        </div>
      )}

      {step === 'check' && (
        <div className="import-system">
          <p className="settings__hint">
            Tap anything to leave it out. Nothing already in Household is changed.
            {parsed.tooMany && ` Only the first ${MAX_IMPORT} tasks are here; import the rest in another go.`}
          </p>
          {ROUTINES.some((r) => parsed[r].length > 0) && (
            <ul className="import-system__list" aria-label="Opening and Closing">
              {ROUTINES.filter((r) => parsed[r].length > 0).map((r) => (
                <CheckRow
                  key={r}
                  on={added[r].length > 0 && isOn(r)}
                  disabled={!added[r].length}
                  title={ROUTINE_LABEL[r]}
                  detail={added[r].length ? `Adds ${stepCountLabel(added[r].length)}: ${added[r].join(', ')}` : 'These steps are already there'}
                  onToggle={(on) => toggle(r, on)}
                />
              ))}
            </ul>
          )}
          {rows.length > 0 && (
            <ul className="import-system__list" aria-label="Tasks">
              {rows.map((r, i) => (
                <CheckRow
                  key={i}
                  on={isOn(`task-${i}`, !r.duplicate)}
                  title={r.name}
                  detail={rowDetail(r, today, scheduleLabel)}
                  flags={r.duplicate ? ['Already on your plan', ...r.flags] : r.flags}
                  onToggle={(on) => toggle(`task-${i}`, on)}
                />
              ))}
            </ul>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="import-system__footer">
            <PrimaryButton compact disabled={!importing || busy} onClick={save}>
              {importing ? `Import ${importing}` : 'Nothing to import'}
            </PrimaryButton>
          </div>
        </div>
      )}

      {step === 'done' && (
        <div className="import-system">
          <p className="settings__text" role="status">
            Added {result}. You can change any of it in Plan.
          </p>
          <PrimaryButton compact onClick={() => navigate('/plan', { replace: true })}>
            See your plan
          </PrimaryButton>
        </div>
      )}
    </main>
  );
}

function CheckRow({
  on,
  title,
  detail,
  flags = [],
  disabled,
  onToggle,
}: {
  on: boolean;
  title: string;
  detail: string;
  flags?: string[];
  disabled?: boolean;
  onToggle: (on: boolean) => void;
}) {
  return (
    <li>
      <button
        type="button"
        role="checkbox"
        aria-checked={on}
        disabled={disabled}
        className={on ? 'import-row' : 'import-row import-row--off'}
        onClick={() => onToggle(on)}
      >
        <span className="import-row__check" aria-hidden>
          {on && <Icon name="check" size={14} />}
        </span>
        <span className="import-row__text">
          <span className="import-row__title">{title}</span>
          <span className="import-row__detail">{detail}</span>
          {flags.map((f) => (
            <span key={f} className="import-row__flag">
              {f}
            </span>
          ))}
        </span>
      </button>
    </li>
  );
}
