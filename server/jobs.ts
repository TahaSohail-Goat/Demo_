import { STAGE } from '../shared/domain.ts';
import { getClinicRow, moveClinic } from './clinics.ts';
import { logActivity, type Context } from './context.ts';
import { transaction } from './db.ts';
import { isoDate, isQuietHours, nextTextingWindow } from './time.ts';

/** Sends queued texts whose window has opened, re-checking consent and the hour first. */
function releaseQueuedTexts(ctx: Context): void {
  const now = ctx.now();
  const due = ctx.db
    .prepare(
      `SELECT id, clinic_id, recipient FROM outbox
       WHERE status = 'queued' AND send_at <= ? ORDER BY send_at, id`,
    )
    .all(now.toISOString()) as { id: number; clinic_id: string; recipient: string }[];

  for (const message of due) {
    transaction(ctx.db, () => {
      const clinic = getClinicRow(ctx, message.clinic_id);
      if (!clinic.sms_consent_at || clinic.phone !== message.recipient) {
        ctx.db.prepare("UPDATE outbox SET status = 'cancelled' WHERE id = ?").run(message.id);
        logActivity(ctx, clinic.id, {
          kind: 'sent',
          title: 'Queued text cancelled',
          body: 'The number changed, so consent no longer covers it.',
        });
      } else if (isQuietHours(clinic.state, now)) {
        ctx.db
          .prepare('UPDATE outbox SET send_at = ? WHERE id = ?')
          .run(nextTextingWindow(clinic.state, now).toISOString(), message.id);
      } else {
        ctx.db
          .prepare("UPDATE outbox SET status = 'sent', sent_at = ? WHERE id = ?")
          .run(now.toISOString(), message.id);
        logActivity(ctx, clinic.id, { kind: 'sent', title: 'Queued text went out' });
      }
    });
  }
}

/** Brings Closed Lost clinics back to Inquiry on their revisit date. */
function reviveRevisits(ctx: Context): void {
  const due = ctx.db
    .prepare('SELECT id FROM clinics WHERE stage = ? AND revisit_on <= ?')
    .all(STAGE.closedLost, isoDate(ctx.now())) as { id: string }[];
  for (const { id } of due) moveClinic(ctx, id, STAGE.inquiry);
}

export function runDueJobs(ctx: Context): void {
  releaseQueuedTexts(ctx);
  reviveRevisits(ctx);
}
