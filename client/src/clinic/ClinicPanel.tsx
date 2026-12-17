import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { STAGE, STAGES } from '../../../shared/domain.ts';
import type { ClinicDetail, Rep } from '../../../shared/types.ts';
import { initials, monogram, plural, shortDate } from '../format.ts';
import { useBoard, useClinic, useMoveClinic } from '../queries.ts';
import { Avatar } from '../ui/Avatar.tsx';
import { CloseButton } from '../ui/CloseButton.tsx';
import { Dialog } from '../ui/Dialog.tsx';
import { Icon } from '../ui/icons.tsx';
import { useToast } from '../ui/toast.ts';
import { ActivityList } from './ActivityList.tsx';
import { ContractCard } from './ContractCard.tsx';
import { DetailsSection } from './DetailsSection.tsx';
import { HoldingItUp } from './HoldingItUp.tsx';
import { NoteForm } from './NoteForm.tsx';

export function ClinicPanel() {
  const { id } = useParams() as { id: string };
  const navigate = useNavigate();
  const clinic = useClinic(id);
  const board = useBoard();
  const close = () => navigate('/');

  return (
    <Dialog label={clinic.data?.name ?? 'Clinic'} variant="panel" width={480} onClose={close}>
      {clinic.data && board.data ? (
        <PanelBody key={id} clinic={clinic.data} reps={board.data.reps} onClose={close} />
      ) : (
        <div className="panel__message">
          <CloseButton label="Back to the board" onClick={close} />
          {clinic.isError ? (
            <p role="alert">{clinic.error.message}</p>
          ) : (
            <p role="status">Loading…</p>
          )}
        </div>
      )}
    </Dialog>
  );
}

interface PanelBodyProps {
  clinic: ClinicDetail;
  reps: Rep[];
  onClose: () => void;
}

function PanelBody({ clinic, reps, onClose }: PanelBodyProps) {
  const navigate = useNavigate();
  const toast = useToast();
  const move = useMoveClinic();
  const [noting, setNoting] = useState(false);

  const moveTo = (stage: number) =>
    move.mutate(
      { id: clinic.id, stage },
      {
        onSuccess: ({ needsOwner }) => {
          if (needsOwner) {
            navigate(`/clinics/${clinic.id}/assign/${STAGES[stage]!.lane}`, {
              state: { from: `/clinics/${clinic.id}` },
            });
          }
        },
      },
    );

  const markWon = () =>
    move.mutate(
      { id: clinic.id, stage: STAGE.closedWon },
      {
        onSuccess: () => {
          toast(`${clinic.name} is won`);
          onClose();
        },
      },
    );

  const summary = [
    [clinic.city, clinic.state].filter(Boolean).join(', '),
    plural(clinic.sites, 'location'),
    clinic.figures.clients !== null && plural(clinic.figures.clients, 'active client'),
  ];

  return (
    <div className="panel">
      <header className="panel__head">
        <div className="panel__title">
          <span className="monogram" aria-hidden="true">
            {monogram(clinic.name)}
          </span>
          <div>
            <h1>{clinic.name}</h1>
            <p>{summary.filter(Boolean).join(' · ')}</p>
          </div>
          <CloseButton label="Back to the board" onClick={onClose} />
        </div>
        <StageProgress clinic={clinic} onMove={moveTo} disabled={move.isPending} />
      </header>

      <div className="panel__scroll">
        <HoldingItUp clinic={clinic} />

        <Section title="Who owns it">
          <Owners clinic={clinic} reps={reps} />
        </Section>

        <Section title="Contract">
          <ContractCard clinic={clinic} />
        </Section>

        <Section title="Main contact">
          <MainContact clinic={clinic} />
        </Section>

        <DetailsSection clinic={clinic} />

        <Section title="Activity">
          <ActivityList entries={clinic.activity} />
        </Section>
      </div>

      {noting ? (
        <NoteForm clinicId={clinic.id} onDone={() => setNoting(false)} />
      ) : (
        <footer className="panel__actions">
          <Link to={`/clinics/${clinic.id}/compose/email`} className="button">
            <Icon name="mail" weight={1.9} />
            Email
          </Link>
          <Link to={`/clinics/${clinic.id}/compose/sms`} className="button">
            <Icon name="text" weight={1.9} />
            Text
          </Link>
          <button type="button" className="button" onClick={() => setNoting(true)}>
            <Icon name="note" weight={1.9} />
            Note
          </button>
          <button
            type="button"
            className="button button--primary"
            disabled={clinic.stage === STAGE.closedWon || move.isPending}
            onClick={markWon}
          >
            <Icon name="check" weight={2.1} />
            {clinic.stage === STAGE.closedWon ? 'Won' : 'Mark won'}
          </button>
        </footer>
      )}
    </div>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="section">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

interface StageProgressProps {
  clinic: ClinicDetail;
  onMove: (stage: number) => void;
  disabled: boolean;
}

function segmentState(index: number, stage: number): string {
  if (stage === STAGE.closedLost) return index === stage ? 'lost' : 'ahead';
  return index < stage ? 'done' : index === stage ? 'here' : 'ahead';
}

function StageProgress({ clinic, onMove, disabled }: StageProgressProps) {
  const { stage, days } = clinic;
  const { clockDays } = STAGES[stage]!;
  const closed = stage >= STAGE.closedWon;
  const late = !closed && days > clockDays;
  return (
    <div className="progress">
      <div className="progress__track" aria-hidden="true">
        {STAGES.map(({ name }, index) => (
          <span key={name} className={`is-${segmentState(index, stage)}`} />
        ))}
      </div>
      <div className="progress__row">
        <label>
          Stage{' '}
          <select
            value={stage}
            disabled={disabled}
            onChange={(event) => onMove(Number(event.target.value))}
          >
            {STAGES.map(({ name }, index) => (
              <option key={name} value={index}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <span className={`progress__days tnum${late ? ' is-late' : ''}`}>
          {closed ? (
            <>since {plural(days, 'day')} ago</>
          ) : (
            <>
              day <strong>{days}</strong> of {clockDays}
            </>
          )}
        </span>
        {!closed && (
          <span className={`progress__bar${late ? ' is-late' : ''}`}>
            <i style={{ width: `${Math.min(days / clockDays, 1) * 100}%` }} />
          </span>
        )}
      </div>
    </div>
  );
}

function Owners({ clinic, reps }: { clinic: ClinicDetail; reps: Rep[] }) {
  const rows = [
    {
      role: 'SDR',
      rep: reps.find((rep) => rep.id === clinic.sdr),
      caption: 'SDR · sourced it',
      did: clinic.demoBookedAt
        ? ['booked the demo', shortDate(clinic.demoBookedAt)]
        : ['added', shortDate(clinic.createdAt)],
    },
    {
      role: 'AE',
      rep: reps.find((rep) => rep.id === clinic.ae),
      caption: 'Account executive · closing',
      did: null,
    },
  ];
  return (
    <div className="box owners">
      {rows.map(({ role, rep, caption, did }) => (
        <div key={role} className={`owner owner--${role.toLowerCase()}`}>
          {rep ? (
            <Avatar text={rep.id} color={rep.color} />
          ) : (
            <span className="avatar avatar--row avatar--empty" aria-hidden="true">
              –
            </span>
          )}
          <span className="owner__name">
            <small>{caption}</small>
            <span>{rep?.name ?? 'Nobody yet'}</span>
          </span>
          {rep && did && (
            <span className="owner__did tnum">
              {did[0]}
              <br />
              {did[1]}
            </span>
          )}
          <Link
            to={`/clinics/${clinic.id}/assign/${role}`}
            state={{ from: `/clinics/${clinic.id}` }}
            className="button button--small"
            aria-label={`${rep ? 'Change' : 'Assign'} ${role}`}
          >
            {rep ? 'Change' : 'Assign'}
          </Link>
        </div>
      ))}
    </div>
  );
}

function MainContact({ clinic }: { clinic: ClinicDetail }) {
  const { contact } = clinic;
  const name = contact.name ?? 'No contact name yet';
  const texts = contact.phone
    ? contact.smsConsent
      ? 'texts allowed'
      : 'no consent to text'
    : 'no mobile on file';
  return (
    <div className="box contact">
      <Avatar text={contact.name ? initials(contact.name) : '?'} color="#4A4458" />
      <span className="contact__name">
        <span>{name}</span>
        <small>{[contact.title, texts].filter(Boolean).join(' · ')}</small>
      </span>
      <Link
        to={`/clinics/${clinic.id}/compose/email`}
        className="icon-button"
        aria-label={`Email ${contact.name ?? clinic.name}`}
      >
        <Icon name="mail" size={14} weight={1.9} />
      </Link>
      <Link
        to={`/clinics/${clinic.id}/compose/sms`}
        className="icon-button"
        aria-label={`Text ${contact.name ?? clinic.name}`}
      >
        <Icon name="text" size={14} weight={1.9} />
      </Link>
    </div>
  );
}
