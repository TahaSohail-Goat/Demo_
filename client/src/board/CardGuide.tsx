import { useNavigate } from 'react-router';
import type { ClinicCard } from '../../../shared/types.ts';
import { useBoard } from '../queries.ts';
import { CloseButton } from '../ui/CloseButton.tsx';
import { Dialog } from '../ui/Dialog.tsx';
import { Tile } from './Tile.tsx';

const base = { contactName: null, sdr: null, ae: null, quote: null, facts: null, flag: null };

const EXAMPLES: { card: ClinicCard; lead: string; text: string }[] = [
  {
    card: {
      ...base,
      id: 'guide-1',
      name: 'Sound Bridge Therapy',
      geo: 'Renton, WA',
      source: 'Facebook',
      stage: 0,
      days: 0,
      quote: '“Drowning in paper session notes and our scheduler quit last month.”',
    },
    lead: 'Nobody has asked yet.',
    text: 'So it carries what they typed, not a stats row of numbers we don’t have. Unowned shows as a button you can press, not a tint.',
  },
  {
    card: {
      ...base,
      id: 'guide-2',
      name: 'Cedar Summit ABA',
      geo: 'Federal Way, WA',
      source: 'Indeed',
      stage: 1,
      days: 3,
      sdr: 'AL',
      facts: '68 clients · 5 BCBA · 24 RBT · on Sheets + Jane',
    },
    lead: 'After discovery',
    text: 'the quote gives way to the figures, on one line. Clock at 3 of 5 days — nothing to see.',
  },
  {
    card: {
      ...base,
      id: 'guide-3',
      name: 'Evergreen Behavior Studio',
      geo: 'Kirkland, WA',
      source: 'Facebook',
      stage: 6,
      days: 9,
      sdr: 'AL',
      ae: 'DK',
      flag: { tone: 'red', text: 'Contract sent 9 days ago · never opened' },
    },
    lead: 'Past its clock.',
    text: 'Bar full and red, border warmed, the reason stated in words. Red is also the longest bar, so it reads without relying on colour.',
  },
  {
    card: {
      ...base,
      id: 'guide-4',
      name: 'Sunrise Spectrum Services',
      geo: 'Reno, NV',
      source: 'Facebook',
      stage: 3,
      days: 10,
      sdr: 'AL',
      flag: { tone: 'amber', text: 'In the AE lane with no account owner' },
    },
    lead: 'The handoff gap.',
    text: 'Alex sourced it and stays on the card; the empty AE slot sits right beside, so the hole is obvious.',
  },
];

/** A legend for the board, drawn with the real tile so it can never fall out of date. */
export function CardGuide() {
  const navigate = useNavigate();
  const { data } = useBoard();
  return (
    <Dialog label="How to read a card" variant="panel" width={480} onClose={() => navigate('/')}>
      <div className="guide">
        <div className="dialog__title">
          <div>
            <h1>How to read a card</h1>
            <p>
              Four elements. The clock on the right is the one to watch — a stage has an expected
              length, and the bar fills against it.
            </p>
          </div>
          <CloseButton label="Close guide" onClick={() => navigate('/')} />
        </div>
        {EXAMPLES.map(({ card, lead, text }) => (
          <div key={card.id} className="guide__row">
            {/* A picture of a tile: its links are not meant to be followed from here. */}
            <div className="guide__card" inert>
              <Tile clinic={card} reps={data?.reps ?? []} />
            </div>
            <p>
              <strong>{lead}</strong> {text}
            </p>
          </div>
        ))}
        <p className="guide__foot">
          Funders, figures and the next step are a click away in the clinic’s panel, so fifteen
          cards can be read at a glance.
        </p>
      </div>
    </Dialog>
  );
}
