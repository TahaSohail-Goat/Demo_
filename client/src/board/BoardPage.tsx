import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Outlet, useNavigate } from 'react-router';
import {
  isClosed,
  isOverClock,
  needsOwner,
  ownerRole,
  STAGE,
  STAGES,
} from '../../../shared/domain.ts';
import type { Board, ClinicCard } from '../../../shared/types.ts';
import { useBoard, useMoveClinic } from '../queries.ts';
import { Icon } from '../ui/icons.tsx';
import { Masthead, type Filters } from './Masthead.tsx';
import { Tile } from './Tile.tsx';
import { useTileDrag } from './useTileDrag.ts';

const NO_FILTERS: Filters = { search: '', scope: 'all', source: 'All' };

function matches(clinic: ClinicCard, filters: Filters, me: string): boolean {
  if (filters.source !== 'All' && clinic.source !== filters.source) return false;
  if (filters.scope === 'mine' && clinic.sdr !== me && clinic.ae !== me) return false;
  if (filters.scope === 'unassigned' && (isClosed(clinic.stage) || !needsOwner(clinic))) {
    return false;
  }
  const haystack = [clinic.name, clinic.geo, clinic.contactName, clinic.source]
    .join(' ')
    .toLowerCase();
  return filters.search
    .toLowerCase()
    .split(/\s+/)
    .every((word) => haystack.includes(word));
}

/** The board. Panels and dialogs are child routes, so it stays mounted underneath them. */
export function BoardPage() {
  const board = useBoard();
  const [filters, setFilters] = useState(NO_FILTERS);
  const clinics = board.data?.clinics;

  const open = useMemo(() => clinics?.filter((c) => !isClosed(c.stage)) ?? [], [clinics]);

  return (
    <div className="page">
      <Masthead
        filters={filters}
        onChange={(change) => setFilters((current) => ({ ...current, ...change }))}
        open={open.length}
        late={open.filter(isOverClock).length}
        unowned={open.filter(needsOwner).length}
      />
      {board.data ? (
        <Lanes board={board.data} filters={filters} />
      ) : (
        <main className="board-message">
          {board.isError ? (
            <>
              <p role="alert">{board.error.message}</p>
              <button type="button" className="button" onClick={() => board.refetch()}>
                Try again
              </button>
            </>
          ) : (
            <p role="status">Loading the board…</p>
          )}
        </main>
      )}
      <Outlet />
    </div>
  );
}

function Lanes({ board, filters }: { board: Board; filters: Filters }) {
  const navigate = useNavigate();
  const { mutate } = useMoveClinic();
  const [announcement, setAnnouncement] = useState('');
  const refocus = useRef<string | null>(null);

  const move = (id: string, stage: number) => {
    const clinic = board.clinics.find((c) => c.id === id)!;
    setAnnouncement(`${clinic.name} moved to ${STAGES[stage]!.name}`);
    mutate(
      { id, stage },
      {
        onSuccess: ({ needsOwner }) => {
          if (needsOwner) navigate(`/clinics/${id}/assign/${ownerRole(stage)}`);
        },
      },
    );
  };
  const { dragId, overStage, scroller, ghost, columnRef, tileHandlers } = useTileDrag(move);

  // A tile remounts in its new column, so put keyboard focus back on it.
  useEffect(() => {
    if (!refocus.current) return;
    document.querySelector<HTMLElement>(`[data-clinic="${refocus.current}"]`)?.focus();
    refocus.current = null;
  }, [board]);

  const shown = board.clinics.filter((clinic) => matches(clinic, filters, board.me));
  const filtered = filters.scope !== 'all' || filters.source !== 'All' || filters.search.trim();

  return (
    <main className="board" ref={scroller}>
      <div className="board__inner">
        <p className="board__hint">
          <Icon name="drag" size={14} />
          <span>
            Drag a tile to another stage, or focus a clinic name and press ← →. The stage clock
            restarts on the move, and crossing into the AE lane asks for an owner.{' '}
            <Link to="/guide">How to read a card</Link>
          </span>
        </p>

        <div className="lanes">
          <div className="lane lane--sdr">
            <strong>SDR</strong>
            <span>sources it, qualifies it, books the demo</span>
          </div>
          <div className="lane lane--ae">
            <strong>Account executive</strong>
            <span>
              takes it from the demo through signature — the handoff is the seam to the left
            </span>
          </div>
        </div>

        <div className="columns">
          {STAGES.map(({ name }, stage) => {
            const cards = shown.filter((clinic) => clinic.stage === stage);
            const hot = overStage === stage && dragId !== null;
            return (
              <section key={name} className="column" aria-label={name}>
                <div className="column__head">
                  <h2
                    className={
                      stage === STAGE.closedWon
                        ? 'is-won'
                        : stage === STAGE.closedLost
                          ? 'is-lost'
                          : undefined
                    }
                  >
                    {name}
                  </h2>
                  <span className="column__count tnum">{cards.length}</span>
                </div>
                <div
                  ref={columnRef(stage)}
                  className={`column__stack${hot ? ' column__stack--hot' : ''}`}
                >
                  {cards.map((clinic) => (
                    <Tile
                      key={clinic.id}
                      clinic={clinic}
                      reps={board.reps}
                      lifted={dragId === clinic.id}
                      handlers={tileHandlers(clinic)}
                      onKeyMove={(target) => {
                        refocus.current = clinic.id;
                        move(clinic.id, target);
                      }}
                    />
                  ))}
                  {cards.length === 0 && (
                    <p className="column__empty">
                      {hot ? 'Drop it here' : filtered ? 'No match' : 'Nothing here'}
                    </p>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </div>
      <p className="visually-hidden" role="status">
        {announcement}
      </p>
      {dragId && <div ref={ghost} className="ghost" aria-hidden="true" />}
    </main>
  );
}
