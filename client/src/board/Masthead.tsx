import { Link } from 'react-router';
import { SOURCES, type Source } from '../../../shared/domain.ts';
import { Icon } from '../ui/icons.tsx';
import { SOURCE_COLORS } from './sources.ts';

export type Scope = 'all' | 'mine' | 'unassigned';

export interface Filters {
  search: string;
  scope: Scope;
  source: Source | 'All';
}

interface MastheadProps {
  filters: Filters;
  onChange: (change: Partial<Filters>) => void;
  open: number;
  late: number;
  unowned: number;
}

const SCOPES: { id: Scope; label: string }[] = [
  { id: 'all', label: 'Everyone' },
  { id: 'mine', label: 'Mine' },
  { id: 'unassigned', label: 'Unassigned' },
];

export function Masthead({ filters, onChange, open, late, unowned }: MastheadProps) {
  return (
    <header className="masthead">
      <div className="masthead__row">
        <div className="brand">
          <div className="brand__mark" aria-hidden="true">
            T
          </div>
          <h1>Clinic pipeline</h1>
        </div>

        <label className="search">
          <Icon name="search" />
          <input
            type="search"
            aria-label="Search the board"
            placeholder="Clinic, city, contact, source"
            value={filters.search}
            onChange={(event) => onChange({ search: event.target.value })}
          />
        </label>

        <div role="group" aria-label="Scope" className="segmented">
          {SCOPES.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={filters.scope === id}
              onClick={() => onChange({ scope: id })}
            >
              {label}
              {id === 'unassigned' && unowned > 0 && <span className="badge tnum">{unowned}</span>}
            </button>
          ))}
        </div>

        <Link to="/add" className="button button--primary masthead__add">
          <Icon name="plus" weight={2.2} />
          Add clinic
        </Link>
      </div>

      <div className="masthead__filters">
        <span className="masthead__label" id="source-label">
          Source
        </span>
        <div role="group" aria-labelledby="source-label" className="chips">
          {(['All', ...SOURCES] as const).map((source) => (
            <button
              key={source}
              type="button"
              className="chip"
              aria-pressed={filters.source === source}
              onClick={() => onChange({ source })}
            >
              {source !== 'All' && (
                <i className="dot" style={{ background: SOURCE_COLORS[source] }} />
              )}
              {source}
            </button>
          ))}
        </div>
        <p className="masthead__counts tnum">
          <strong>{open}</strong> open · <strong className="is-late">{late}</strong> past their
          stage clock · <strong>{unowned}</strong> waiting on an owner
        </p>
      </div>
    </header>
  );
}
