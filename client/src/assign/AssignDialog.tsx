import { useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router';
import { firstName, STAGES, type Role } from '../../../shared/domain.ts';
import type { Board, ClinicCard } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { plural, returnDay } from '../format.ts';
import { useBoard, useWrite } from '../queries.ts';
import { Avatar } from '../ui/Avatar.tsx';
import { CloseButton } from '../ui/CloseButton.tsx';
import { Dialog } from '../ui/Dialog.tsx';
import { Icon } from '../ui/icons.tsx';
import { useToast } from '../ui/toast.ts';

const ROLE_TITLE: Record<Role, string> = { SDR: 'an SDR', AE: 'an account executive' };
/** Open deals at which a rep's bar turns amber. */
const HEAVY_LOAD = 7;

export function AssignDialog() {
  const { id, role } = useParams() as { id: string; role: string };
  const navigate = useNavigate();
  const { state } = useLocation() as { state: { from?: string } | null };
  const { data } = useBoard();
  const close = () => navigate(state?.from ?? '/');

  if (role !== 'SDR' && role !== 'AE') return <Navigate to="/" replace />;
  if (!data) return null;
  const clinic = data.clinics.find((c) => c.id === id);
  if (!clinic) return <Navigate to="/" replace />;

  return (
    <Dialog label={`Assign ${ROLE_TITLE[role]}`} variant="modal" width={520} onClose={close}>
      <Picker board={data} clinic={clinic} role={role} onClose={close} />
    </Dialog>
  );
}

interface PickerProps {
  board: Board;
  clinic: ClinicCard;
  role: Role;
  onClose: () => void;
}

function Picker({ board, clinic, role, onClose }: PickerProps) {
  const toast = useToast();
  const reps = board.reps.filter((rep) => rep.role === role); // Already least loaded first.
  const next = reps.find((rep) => !rep.backOn);
  const currentId = role === 'SDR' ? clinic.sdr : clinic.ae;
  const [choice, setChoice] = useState<string>(currentId ?? (next ? 'auto' : ''));
  const assign = useWrite((rep: string | null) => api.assign(clinic.id, role, rep));

  const chosen = choice === 'auto' ? next : reps.find((rep) => rep.id === choice);
  const heaviest = Math.max(HEAVY_LOAD, ...reps.map((rep) => rep.openDeals));
  const sdr = board.reps.find((rep) => rep.id === clinic.sdr);

  let verdict = 'Nobody picked yet';
  if (choice === 'pool') verdict = 'Goes back to the pool';
  else if (chosen) {
    verdict = `${chosen.id === currentId ? 'Stays with' : 'Goes to'} ${firstName(chosen.name)}`;
    if (chosen.backOn) verdict += ` — back ${returnDay(chosen.backOn)}`;
  }

  const submit = () =>
    assign.mutate(choice === 'pool' ? null : choice, {
      onSuccess: () => {
        toast(
          choice === 'pool'
            ? `${clinic.name} is back in the pool`
            : `${firstName(chosen!.name)} has ${clinic.name}`,
        );
        onClose();
      },
    });

  return (
    <>
      <header className="dialog__head dialog__title">
        <div>
          <h1>Assign {ROLE_TITLE[role]}</h1>
          <p>
            {clinic.name} · {plural(clinic.days, 'day')} in {STAGES[clinic.stage]!.name}
            {currentId ? '' : ' with no owner'}
          </p>
        </div>
        <CloseButton label="Close" onClick={onClose} />
      </header>

      <div className="dialog__scroll picker" role="radiogroup" aria-label="New owner">
        <label className="option option--auto">
          <input
            type="radio"
            name="owner"
            checked={choice === 'auto'}
            disabled={!next}
            onChange={() => setChoice('auto')}
          />
          <span className="option__icon">
            <Icon name="rotation" size={17} weight={1.9} />
          </span>
          <span className="option__text">
            <strong>Next in rotation</strong>
            <small>
              {next
                ? `${next.name} — carrying the fewest open deals`
                : 'Everyone is out of office right now'}
            </small>
          </span>
          <span className="option__tick">
            <Icon name="check" size={18} weight={2.4} />
          </span>
        </label>

        <p className="picker__or">Or pick someone</p>

        {reps.map((rep) => (
          <label key={rep.id} className={`option${rep.backOn ? ' option--away' : ''}`}>
            <input
              type="radio"
              name="owner"
              checked={choice === rep.id}
              onChange={() => setChoice(rep.id)}
            />
            <Avatar text={rep.id} color={rep.backOn ? '#6B6480' : rep.color} size="picker" />
            <span className="option__text">
              <span>{rep.name}</span>
              <small>
                {rep.backOn ? `Out of office until ${returnDay(rep.backOn)}` : rep.email}
              </small>
            </span>
            <span className="load">
              <strong className="tnum">{rep.openDeals}</strong>
              <small>open deals</small>
              <span className="load__bar">
                <i
                  style={{
                    width: `${(rep.openDeals / heaviest) * 100}%`,
                    background: rep.backOn
                      ? '#9A94AB'
                      : rep.openDeals >= HEAVY_LOAD
                        ? '#C07C05'
                        : rep.color,
                  }}
                />
              </span>
            </span>
          </label>
        ))}

        <label className="option option--pool">
          <input
            type="radio"
            name="owner"
            checked={choice === 'pool'}
            onChange={() => setChoice('pool')}
          />
          <span className="option__icon">–</span>
          <span className="option__text">
            <span>Send it back to the pool</span>
            <small>
              {role === 'AE' && sdr
                ? `${firstName(sdr.name)} stays on as the sourcing SDR either way`
                : 'It waits under Unassigned until somebody takes it'}
            </small>
          </span>
        </label>

        <p className="picker__why">
          Rotation is least-loaded, not strict round robin — strict order would hand the whole
          backlog to whoever just came back from a week off. Anyone out of office is skipped rather
          than queued behind, so nothing waits on someone who isn’t there.
        </p>
      </div>

      <footer className="dialog__foot">
        <span role="status">{verdict}</span>
        <button type="button" className="button" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="button button--primary"
          disabled={!choice || assign.isPending}
          onClick={submit}
        >
          {choice === 'pool' ? 'Unassign' : 'Assign and notify'}
        </button>
      </footer>
    </>
  );
}
