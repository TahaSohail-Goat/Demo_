import type { HTMLAttributes, KeyboardEvent } from 'react';
import { Link } from 'react-router';
import { isClosed, isOverClock, needsOwner, ownerRole, STAGES } from '../../../shared/domain.ts';
import type { ClinicCard, Rep } from '../../../shared/types.ts';
import { Avatar } from '../ui/Avatar.tsx';
import { SOURCE_COLORS } from './sources.ts';

interface TileProps {
  clinic: ClinicCard;
  reps: Rep[];
  lifted?: boolean;
  onKeyMove?: (stage: number) => void;
  handlers?: HTMLAttributes<HTMLElement>;
}

export function Tile({ clinic, reps, lifted = false, onKeyMove, handlers }: TileProps) {
  const role = ownerRole(clinic.stage);
  const unowned = needsOwner(clinic);
  // In the AE lane the sourcing SDR stays on the tile beside the empty AE slot.
  const shownId = role === 'AE' ? (clinic.ae ?? clinic.sdr) : clinic.sdr;
  const shown = reps.find((rep) => rep.id === shownId);

  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    const target = clinic.stage + (step ?? 0);
    if (!step || !onKeyMove || target < 0 || target >= STAGES.length) return;
    event.preventDefault();
    onKeyMove(target);
  };

  return (
    <article
      className={`tile${isOverClock(clinic) ? ' tile--late' : ''}${lifted ? ' tile--lifted' : ''}`}
      {...handlers}
    >
      <Link
        to={`/clinics/${clinic.id}`}
        draggable={false}
        onKeyDown={onKeyDown}
        data-clinic={clinic.id}
        className="tile__link"
      >
        <h3>{clinic.name}</h3>
        <p>{clinic.geo}</p>
      </Link>

      {clinic.quote && <p className="tile__quote">{clinic.quote}</p>}
      {clinic.facts && <p className="tile__facts tnum">{clinic.facts}</p>}
      {clinic.flag && (
        <p className={`tile__flag tone tone--${clinic.flag.tone}`}>{clinic.flag.text}</p>
      )}

      <div className="tile__foot">
        <span className="tile__source">
          <i className="dot" style={{ background: SOURCE_COLORS[clinic.source] }} />
          {clinic.source}
        </span>
        <span className="tile__owner">
          {shown && (
            <Avatar
              size="tile"
              text={shown.id}
              color={shown.color}
              title={`${shown.name} · ${shown.role}`}
            />
          )}
          {unowned && (
            <Link
              to={`/clinics/${clinic.id}/assign/${role}`}
              draggable={false}
              className="assign-chip"
              aria-label={`Assign ${role} to ${clinic.name}`}
            >
              Assign {role}
            </Link>
          )}
        </span>
        <StageClock stage={clinic.stage} days={clinic.days} />
      </div>
    </article>
  );
}

/** Days in the stage against how long the stage should take. */
function StageClock({ stage, days }: { stage: number; days: number }) {
  if (isClosed(stage)) {
    return (
      <span className="clock">
        <span className="clock__age">—</span>
        <span className="clock__bar" />
      </span>
    );
  }
  const { clockDays } = STAGES[stage]!;
  const share = Math.min(days / clockDays, 1);
  const tone = days > clockDays ? 'late' : share >= 0.7 ? 'soon' : 'fine';
  return (
    <span className={`clock clock--${tone}`} title={`Day ${days} of an expected ${clockDays}`}>
      <span className="clock__age tnum">{days}d</span>
      <span className="clock__bar">
        <i style={{ width: `${Math.round(share * 100)}%` }} />
      </span>
    </span>
  );
}
