import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Icon, PageHeader, PrimaryButton } from '../../ui';
import { ShowDropdown } from '../../ui/ShowDropdown';
import { removeOneOff, restoreOneOff, useDepartments, useOneOffs, useRoutines, useTasks } from '../../data/tasks';
import { useHouseholdDay } from '../../data/day';
import { useNow } from '../../ui/useNow';
import { UndoToast } from '../../ui/UndoToast';
import { toDay } from '../../domain/dates';
import { isDeep } from '../../domain/kinds';
import { DeepCleanTag } from '../../ui/DeepCleanTag';
import { oneOffWhen } from '../../domain/oneOffs';
import { loadSuggestedTasks } from '../../data/suggestedTasks';
import type { Cadence, Task } from '../../data/types';
import { CADENCES, CADENCE_LABEL, scheduleLabel, sortTasks, stepCountLabel, taskCountLabel } from '../../domain/tasks';
import './plan.css';

type Filter = 'all' | Cadence;
type Side = 'repeating' | 'oneOff';

/**
 * Plan overview (Figma 16:2341, Weekly filter 16:2861), with a Repeating | One-off toggle under the
 * title (Figma 68:382, 74:178). Repeating is Plan as it always was; One-off lists every one-off
 * that isn't done, soonest first.
 */
export function PlanScreen() {
  const [params, setParams] = useSearchParams();
  const side: Side = params.get('side') === 'one-off' ? 'oneOff' : 'repeating';
  const setSide = (s: Side) => setParams(s === 'oneOff' ? { side: 'one-off' } : {}, { replace: true });
  return (
    <main className="screen plan-screen">
      <PageHeader title="Plan" />
      <div className="screen__body">
        <SideToggle side={side} onChange={setSide} />
      </div>
      {side === 'oneOff' ? <OneOffSide /> : <RepeatingSide />}
    </main>
  );
}

function SideToggle({ side, onChange }: { side: Side; onChange: (s: Side) => void }) {
  const choices: { value: Side; label: string }[] = [
    { value: 'repeating', label: 'Repeating' },
    { value: 'oneOff', label: 'One-off' },
  ];
  return (
    <div className="side-toggle" role="group" aria-label="Which tasks">
      {choices.map((c) => (
        <button
          key={c.value}
          type="button"
          aria-pressed={side === c.value}
          className={side === c.value ? 'side-toggle__option is-selected' : 'side-toggle__option'}
          onClick={() => onChange(c.value)}
        >
          {c.label}
        </button>
      ))}
    </div>
  );
}

function OneOffSide() {
  const oneOffs = useOneOffs();
  const navigate = useNavigate();
  const now = useNow();
  const T = useHouseholdDay(now) ?? toDay(now);
  const [toast, setToast] = useState<{ id: string; name: string } | null>(null);
  if (!oneOffs) return null;
  const remove = async (id: string, name: string) => {
    await removeOneOff(id);
    setToast({ id, name });
  };
  return (
    <>
      <div className="screen__body plan-list">
        {oneOffs.length > 0 ? (
          <section className="plan-group" aria-labelledby="one-offs-heading">
            <div className="plan-group__header">
              <h2 id="one-offs-heading">Soonest first</h2>
              <span>{taskCountLabel(oneOffs.length)}</span>
            </div>
            <ul className="plan-group__rows">
              {oneOffs.map((t) => (
                <li key={t.id} className="one-off-row">
                  <Link to={`/plan/one-offs/${t.id}`} className="one-off-row__main">
                    <span className="task-row__name">{t.name}</span>
                    <span className="one-off-row__when">{oneOffWhen(t.date!, T)}</span>
                  </Link>
                  <button type="button" className="one-off-row__trash" aria-label={`Remove ${t.name}`} onClick={() => remove(t.id, t.name)}>
                    <Icon name="trash" size={20} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <p className="plan-empty">No one-offs right now. Add one for anything that happens just once.</p>
        )}
      </div>
      {toast && (
        <UndoToast
          aboveButton
          text={`${toast.name} is off your list`}
          onUndo={() => restoreOneOff(toast.id)}
          onDone={() => setToast(null)}
        />
      )}
      <div className="records-add">
        <PrimaryButton icon="plus" onClick={() => navigate('/plan/one-offs/new')}>
          Add a one-off
        </PrimaryButton>
      </div>
    </>
  );
}

function RepeatingSide() {
  const tasks = useTasks();
  const departments = useDepartments();
  const routines = useRoutines();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [adding, setAdding] = useState(false);
  const filter = (CADENCES.includes(params.get('show') as Cadence) ? params.get('show') : 'all') as Filter;

  const options = useMemo(
    () => [
      { value: 'all', label: 'All tasks', count: tasks?.length ?? 0 },
      ...CADENCES.map((c) => ({ value: c, label: CADENCE_LABEL[c], count: tasks?.filter((t) => t.cadence === c).length ?? 0 })),
    ],
    [tasks],
  );

  const groups = useMemo(() => {
    if (!tasks || !departments) return [];
    const shown = filter === 'all' ? tasks : tasks.filter((t) => t.cadence === filter);
    return departments
      .map((d) => ({ department: d, tasks: sortTasks(shown.filter((t) => t.departmentId === d.id)) }))
      .filter((g) => g.tasks.length > 0);
  }, [tasks, departments, filter]);

  const deptName = (id: string) => departments?.find((d) => d.id === id)?.name ?? '';

  if (!tasks || !departments) return null;

  return (
    <>
      <div className="screen__body plan-routines">
        <RoutineCard type="opening" steps={routines?.opening?.steps.length ?? 0} />
        <RoutineCard type="closing" steps={routines?.closing?.steps.length ?? 0} />
      </div>

      {tasks.length > 0 ? (
        <>
          <div className="screen__body plan-controls">
            <ShowDropdown
              value={filter}
              options={options}
              onChange={(v) => setParams(v === 'all' ? {} : { show: v }, { replace: true })}
            />
          </div>

          <div className="screen__body plan-list">
            {groups.length === 0 && (
              <p className="plan-empty">No {CADENCE_LABEL[filter as Cadence].toLowerCase()} tasks yet.</p>
            )}
            {groups.map((g) => (
              <section key={g.department.id} className="plan-group" aria-labelledby={`dept-${g.department.id}`}>
                <div className="plan-group__header">
                  <h2 id={`dept-${g.department.id}`}>{g.department.name}</h2>
                  <span>{taskCountLabel(g.tasks.length)}</span>
                </div>
                <ul className="plan-group__rows">
                  {g.tasks.map((t) => (
                    <li key={t.id}>
                      <TaskRow task={t} department={deptName(t.departmentId)} />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      ) : (
        <div className="screen__body plan-start">
          <h2 className="plan-start__title">No tasks yet</h2>
          <p className="plan-start__text">
            Add your own, or start with a set of suggested tasks for each part of the house. You can change or delete any of
            them.
          </p>
          <button
            type="button"
            className="outline-button outline-button--wide"
            disabled={adding}
            onClick={async () => {
              setAdding(true);
              await loadSuggestedTasks();
              setAdding(false);
            }}
          >
            Add suggested tasks
          </button>
        </div>
      )}

      <div className="records-add">
        <PrimaryButton
          icon="plus"
          onClick={() => navigate(filter === 'all' ? '/plan/tasks/new' : `/plan/tasks/new?cadence=${filter}`)}
        >
          Add task
        </PrimaryButton>
      </div>
    </>
  );
}

function RoutineCard({ type, steps }: { type: 'opening' | 'closing'; steps: number }) {
  const title = type === 'opening' ? 'Opening' : 'Closing';
  return (
    <Link to={`/plan/routine/${type}`} className="routine-card">
      <span className="routine-card__icon">
        <Icon name={type === 'opening' ? 'sun' : 'moon'} size={26} />
      </span>
      <span className="routine-card__text">
        <span className="routine-card__title">{title}</span>
        <span className="routine-card__meta">
          <span className="routine-card__required">Required</span> · {steps ? stepCountLabel(steps) : 'No steps yet'}
        </span>
      </span>
      <Icon name="chevron-right" size={22} className="routine-card__chevron" />
    </Link>
  );
}

function TaskRow({ task, department }: { task: Task; department: string }) {
  return (
    <Link to={`/plan/tasks/${task.id}`} className="task-row">
      <span className="task-row__text">
        <span className="task-row__name">{task.name}</span>
        <span className="task-row__meta">
          <span className="task-row__dept">{department}</span>
          {isDeep(task) && <DeepCleanTag />}
          <span>{scheduleLabel(task)}</span>
          {task.paused && <span className="task-row__paused">Paused</span>}
        </span>
      </span>
      <span className="task-row__chevron">
        <Icon name="chevron-right" size={22} />
      </span>
    </Link>
  );
}

