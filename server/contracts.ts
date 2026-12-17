import { randomUUID } from 'node:crypto';
import type { Contract, PublicContract } from '../shared/types.ts';
import { getRep, logActivity, type Context } from './context.ts';
import { transaction } from './db.ts';
import { HttpError } from './errors.ts';
import { deliver } from './outbox.ts';

const TITLE = 'Therapz Service Agreement';

interface ContractRow {
  clinic_id: string;
  token: string;
  sent_at: string;
  opens: number;
  last_opened_at: string | null;
  signed_at: string | null;
  signed_name: string | null;
}

export function getContract({ db }: Context, clinicId: string): Contract | null {
  const row = db.prepare('SELECT * FROM contracts WHERE clinic_id = ?').get(clinicId) as
    ContractRow | undefined;
  if (!row) return null;
  return {
    token: row.token,
    sentAt: row.sent_at,
    opens: row.opens,
    lastOpenedAt: row.last_opened_at,
    signedAt: row.signed_at,
    signedName: row.signed_name,
  };
}

/** Sends the agreement, or the same signing link again if it already went out. */
export function sendContract(ctx: Context, clinicId: string): void {
  transaction(ctx.db, () => {
    const clinic = ctx.db.prepare('SELECT name, email FROM clinics WHERE id = ?').get(clinicId) as
      { name: string; email: string | null } | undefined;
    if (!clinic) throw new HttpError(404, 'That clinic is not on the board.');
    if (!clinic.email) throw new HttpError(409, 'Add an email address for the contact first.');

    const existing = getContract(ctx, clinicId);
    if (existing?.signedAt) throw new HttpError(409, 'That agreement is already signed.');

    const token = existing?.token ?? randomUUID();
    if (!existing) {
      ctx.db
        .prepare('INSERT INTO contracts (clinic_id, token, sent_at) VALUES (?, ?, ?)')
        .run(clinicId, token, ctx.now().toISOString());
    }
    const sender = getRep(ctx, ctx.me).email;
    const link = `/sign/${token}`;
    deliver(ctx, {
      clinicId,
      channel: 'email',
      recipient: clinic.email,
      sender,
      subject: TITLE,
      body: `Your agreement for ${clinic.name} is ready to sign: ${link}`,
    });
    logActivity(ctx, clinicId, {
      kind: 'sent',
      title: existing ? `Signing link resent: ${TITLE}` : `Sent: ${TITLE}`,
      body: `Prefilled from the clinic record, sent from ${sender}.`,
      link,
    });
  });
}

function byToken({ db }: Context, token: string) {
  const row = db
    .prepare(
      `SELECT k.*, c.name AS clinic, c.contact_name FROM contracts k
       JOIN clinics c ON c.id = k.clinic_id WHERE k.token = ?`,
    )
    .get(token) as (ContractRow & { clinic: string; contact_name: string | null }) | undefined;
  if (!row) throw new HttpError(404, 'This signing link is not valid.');
  return row;
}

export function getPublicContract(ctx: Context, token: string): PublicContract {
  const row = byToken(ctx, token);
  return {
    clinic: row.clinic,
    contactName: row.contact_name,
    sentAt: row.sent_at,
    signedAt: row.signed_at,
    signedName: row.signed_name,
  };
}

export function recordOpen(ctx: Context, token: string): void {
  transaction(ctx.db, () => {
    const row = byToken(ctx, token);
    if (row.signed_at) return;
    const opens = row.opens + 1;
    ctx.db
      .prepare('UPDATE contracts SET opens = ?, last_opened_at = ? WHERE token = ?')
      .run(opens, ctx.now().toISOString(), token);
    logActivity(ctx, row.clinic_id, {
      kind: 'contract',
      title: 'Contract opened, not submitted',
      body: opens === 1 ? 'First time it has been opened.' : `Opened ${opens} times so far.`,
    });
  });
}

export function signContract(ctx: Context, token: string, name: string): void {
  transaction(ctx.db, () => {
    const row = byToken(ctx, token);
    if (row.signed_at) throw new HttpError(409, 'This agreement is already signed.');
    ctx.db
      .prepare('UPDATE contracts SET signed_at = ?, signed_name = ? WHERE token = ?')
      .run(ctx.now().toISOString(), name, token);
    logActivity(ctx, row.clinic_id, { kind: 'contract', title: `Contract signed by ${name}` });
  });
}
