import { isOverClock, needsOwner, ownerRole, STAGE, STAGES } from '../../../shared/domain.ts';
import type { ClinicDetail } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { plural, shortDate } from '../format.ts';
import { useWrite } from '../queries.ts';

/** What is actually blocking the deal. The panel leads with it. */
export function HoldingItUp({ clinic }: { clinic: ClinicDetail }) {
  const resolve = useWrite((blockerId: number) => api.resolveBlocker(clinic.id, blockerId));
  const { blocker } = clinic;

  if (clinic.stage === STAGE.closedLost) return <Revisit clinic={clinic} />;
  if (clinic.stage === STAGE.closedWon) return null;

  const reasons = derivedReasons(clinic);
  return (
    <section className="section">
      <h2>Holding it up</h2>
      {blocker && (
        <div className="blocker">
          <h3>{blocker.title}</h3>
          {blocker.body && <p>{blocker.body}</p>}
          <div className="blocker__foot">
            <span>
              Raised {shortDate(blocker.raisedAt)} by {blocker.raisedBy} ·{' '}
              {blocker.days === 0 ? 'today' : `unanswered for ${plural(blocker.days, 'day')}`}
            </span>
            <button
              type="button"
              className="link-button"
              disabled={resolve.isPending}
              onClick={() => resolve.mutate(blocker.id)}
            >
              Mark resolved
            </button>
          </div>
        </div>
      )}
      {!blocker && reasons.length > 0 && (
        <div className="blocker">
          {reasons.map((reason) => (
            <h3 key={reason}>{reason}</h3>
          ))}
        </div>
      )}
      {!blocker && reasons.length === 0 && (
        <p className="quiet">Nothing. It is inside its stage clock and somebody owns it.</p>
      )}
      {clinic.nextStep && (
        <p className="next-step">
          <strong>Next step</strong> {clinic.nextStep}
        </p>
      )}
    </section>
  );
}

function derivedReasons(clinic: ClinicDetail): string[] {
  const { name, clockDays } = STAGES[clinic.stage]!;
  return [
    needsOwner(clinic) &&
      (ownerRole(clinic.stage) === 'AE'
        ? 'In the AE lane with no account owner'
        : 'No SDR has picked it up'),
    clinic.flag?.tone === 'red' && clinic.flag.text,
    isOverClock(clinic) && `${plural(clinic.days, 'day')} in ${name}, expected ${clockDays}`,
  ].filter((reason) => typeof reason === 'string');
}

function Revisit({ clinic }: { clinic: ClinicDetail }) {
  const save = useWrite((date: string | null) => api.setRevisit(clinic.id, date));
  return (
    <section className="section">
      <h2>Revisit</h2>
      <div className="box revisit">
        <label>
          Bring it back to Inquiry on
          <input
            key={clinic.revisitOn}
            type="date"
            defaultValue={clinic.revisitOn ?? ''}
            onBlur={(event) => {
              const date = event.target.value || null;
              if (date !== clinic.revisitOn) save.mutate(date);
            }}
          />
        </label>
        <p>
          {clinic.revisitOn
            ? 'It comes back on its own, with a fresh clock.'
            : 'Leave it empty and it stays lost.'}
        </p>
      </div>
    </section>
  );
}
