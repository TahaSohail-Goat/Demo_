import type { ActivityKind, Rep } from '../shared/types.ts';
import type { Db } from './db.ts';
import { HttpError } from './errors.ts';
import type { Clock } from './time.ts';

/** What every service needs: where the data is, what time it is, and who is asking. */
export interface Context {
  db: Db;
  now: Clock;
  me: string;
}

export type RepRow = Omit<Rep, 'backOn' | 'openDeals'> & { back_on: string | null };

export function getRep({ db }: Context, id: string): RepRow {
  const rep = db.prepare('SELECT * FROM reps WHERE id = ?').get(id) as RepRow | undefined;
  if (!rep) throw new HttpError(400, 'That teammate does not exist.');
  return rep;
}

export function logActivity(
  { db, now }: Context,
  clinicId: string,
  entry: { kind: ActivityKind; title: string; body?: string; link?: string },
): void {
  db.prepare(
    'INSERT INTO activities (clinic_id, kind, title, body, link, at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(
    clinicId,
    entry.kind,
    entry.title,
    entry.body ?? null,
    entry.link ?? null,
    now().toISOString(),
  );
}
