import { STAGE, type Role } from '../shared/domain.ts';
import type { Rep } from '../shared/types.ts';
import { getRep, logActivity, type Context, type RepRow } from './context.ts';
import { transaction } from './db.ts';
import { HttpError } from './errors.ts';
import { deliver } from './outbox.ts';
import { isoDate } from './time.ts';

export function listReps({ db, now }: Context): Rep[] {
  const today = isoDate(now());
  const rows = db
    .prepare(
      `SELECT r.*, (
         SELECT COUNT(*) FROM clinics c
         WHERE c.stage < ? AND CASE r.role WHEN 'SDR' THEN c.sdr_id ELSE c.ae_id END = r.id
       ) AS openDeals
       FROM reps r ORDER BY openDeals, r.name`,
    )
    .all(STAGE.closedWon) as unknown as (RepRow & { openDeals: number })[];
  return rows.map(({ back_on, ...rep }) => ({
    ...rep,
    backOn: back_on && back_on > today ? back_on : null,
  }));
}

/** Whoever can take work today, least loaded first. Out-of-office reps are skipped. */
export function rotation(ctx: Context, role: Role): Rep[] {
  return listReps(ctx).filter((rep) => rep.role === role && !rep.backOn);
}

/** Hands the clinic to a rep, to the next in rotation ("auto"), or back to the pool (null). */
export function assignOwner(
  ctx: Context,
  clinicId: string,
  role: Role,
  choice: string | null,
): void {
  transaction(ctx.db, () => {
    const clinic = ctx.db
      .prepare('SELECT name, sdr_id, ae_id FROM clinics WHERE id = ?')
      .get(clinicId) as { name: string; sdr_id: string | null; ae_id: string | null } | undefined;
    if (!clinic) throw new HttpError(404, 'That clinic is not on the board.');

    const repId = choice === 'auto' ? rotation(ctx, role)[0]?.id : choice;
    if (repId === undefined) {
      throw new HttpError(409, `Every ${role} is out of office, so there is nobody in rotation.`);
    }

    const column = role === 'SDR' ? 'sdr_id' : 'ae_id';
    if (clinic[column] === repId) return;

    const rep = repId ? getRep(ctx, repId) : null;
    if (rep && rep.role !== role) throw new HttpError(400, `${rep.name} is not an ${role}.`);

    ctx.db.prepare(`UPDATE clinics SET ${column} = ? WHERE id = ?`).run(repId, clinicId);
    if (rep) {
      deliver(ctx, {
        clinicId,
        channel: 'email',
        recipient: rep.email,
        sender: 'board@therapz.com',
        subject: `${clinic.name} is yours`,
        body: `You are now the ${role} on ${clinic.name}.`,
      });
    }
    logActivity(ctx, clinicId, {
      kind: 'owner',
      title: rep ? `${role} assigned: ${rep.name}` : `${role} sent back to the pool`,
      ...(rep && { body: `Notified at ${rep.email}.` }),
    });
  });
}
