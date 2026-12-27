import { doneText, elapsed, paceText, resetText, timeLeftText, type PeriodTracker } from '../../domain/tracker';
import './period-track.css';

function Bar({ label, value, tone }: { label: string; value: number; tone: 'time' | 'tasks' }) {
  const pct = Math.round(value * 100);
  return (
    <div className="ptrack__bar-row">
      <span className="ptrack__bar-label">{label}</span>
      <span className={`ptrack__bar ptrack__bar--${tone}`} role="img" aria-label={`${label}: ${pct}%`}>
        <span className="ptrack__fill" style={{ width: `${pct}%` }} />
      </span>
    </div>
  );
}

/**
 * How far along a week, month, season or year is, next to how much of it is done.
 * The two bars side by side show at a glance whether there's plenty of time for what's left.
 */
export function PeriodTrack({ p, showName = false }: { p: PeriodTracker; showName?: boolean }) {
  const pace = paceText(p);
  const tasks = p.total ? p.done / p.total : 0;
  return (
    <div className="ptrack">
      <p className="ptrack__top">
        {showName && <span className="ptrack__name">{p.name}</span>}
        <span className="ptrack__left">{timeLeftText(p)}</span>
        <span className="ptrack__reset">{resetText(p)}</span>
      </p>
      <Bar label="Time" value={elapsed(p)} tone="time" />
      {p.total > 0 && <Bar label="Tasks" value={tasks} tone="tasks" />}
      <p className="ptrack__bottom">
        {doneText(p)}
        {pace && ` · ${pace}`}
      </p>
    </div>
  );
}

/** End of the day: the week, month, season and year at a glance. */
export function PeriodTrackCard({ trackers }: { trackers: PeriodTracker[] }) {
  return (
    <div className="today-card ptrack-card">
      {trackers.map((p) => (
        <PeriodTrack key={p.cadence} p={p} showName />
      ))}
    </div>
  );
}
