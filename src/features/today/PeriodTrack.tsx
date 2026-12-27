import { doneText, elapsed, paceText, resetText, timeLeftText, type PeriodTracker } from '../../domain/tracker';
import './period-track.css';

/** How much of the period has gone by, with a dot marking today */
function TimeBar({ value, label }: { value: number; label: string }) {
  const pct = Math.round(value * 100);
  return (
    <span className="ptrack__bar" role="img" aria-label={label}>
      <span className="ptrack__fill" style={{ width: `${pct}%` }}>
        <span className="ptrack__dot" aria-hidden />
      </span>
    </span>
  );
}

/**
 * How far along a week, month, season or year is, and how many of its tasks are done.
 */
export function PeriodTrack({ p, showName = false }: { p: PeriodTracker; showName?: boolean }) {
  const pace = paceText(p);
  return (
    <div className="ptrack">
      <p className="ptrack__top">
        {showName && <span className="ptrack__name">{p.name}</span>}
        <span className="ptrack__left">{timeLeftText(p)}</span>
        <span className="ptrack__reset">{resetText(p)}</span>
      </p>
      <TimeBar value={elapsed(p)} label={`${Math.round(elapsed(p) * 100)}% of ${p.name.toLowerCase()} has gone by`} />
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
