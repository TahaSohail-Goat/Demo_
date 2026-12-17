import type { Activity, ActivityKind } from '../../../shared/types.ts';
import { shortDate } from '../format.ts';
import { Icon, type IconName } from '../ui/icons.tsx';

const ICONS: Record<ActivityKind, IconName> = {
  received: 'mail',
  sent: 'mail',
  contract: 'document',
  note: 'note',
  stage: 'arrow',
  owner: 'person',
};

export function ActivityList({ entries }: { entries: Activity[] }) {
  return (
    <ol className="activity">
      {entries.map((entry) => (
        <li key={entry.id}>
          <span className={`activity__icon activity__icon--${entry.kind}`}>
            <Icon name={ICONS[entry.kind]} size={10} weight={2.2} />
          </span>
          <div className="activity__head">
            <span>{entry.title}</span>
            <time className="tnum" dateTime={entry.at}>
              {shortDate(entry.at)}
            </time>
          </div>
          {entry.body && (
            <p className={entry.kind === 'received' ? 'activity__quote' : undefined}>
              {entry.body}
            </p>
          )}
          {entry.link && (
            <a href={entry.link} target="_blank" rel="noreferrer">
              Open the page they were sent
            </a>
          )}
        </li>
      ))}
    </ol>
  );
}
