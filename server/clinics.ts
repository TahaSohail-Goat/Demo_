import { z } from 'zod';
import { isClosed, needsOwner, ownerRole, STAGE, STAGES, type Source } from '../shared/domain.ts';
import type { Activity, Blocker, ClinicCard, ClinicDetail, Flag } from '../shared/types.ts';
import { getRep, logActivity, type Context } from './context.ts';
import { getContract } from './contracts.ts';
import { transaction } from './db.ts';
import { HttpError } from './errors.ts';
import { isEmail, normalizePhone } from './intake.ts';
import { daysBetween, isoDate, shortDate } from './time.ts';

export interface ClinicRow {
  id: string;
  name: string;
  city: string | null;
  state: string | null;
  sites: number;
  source: Source;
  funders: string;
  quote: string | null;
  contact_name: string | null;
  contact_title: string | null;
  email: string | null;
  phone: string | null;
  sms_consent_at: string | null;
  sms_consent_source: string | null;
  opt_in_token: string | null;
  opt_in_requested_at: string | null;
  clients: number | null;
  bcba: number | null;
  rbt: number | null;
  current_system: string | null;
  next_step: string | null;
  outcome_note: string | null;
  stage: number;
  stage_entered_at: string;
  demo_booked_at: string | null;
  revisit_on: string | null;
  sdr_id: string | null;
  ae_id: string | null;
  created_at: string;
}

interface CardRow extends ClinicRow {
  contract_sent_at: string | null;
  contract_opens: number | null;
  contract_signed_at: string | null;
  blocker_title: string | null;
}

const CARD_QUERY = `
  SELECT c.*, k.sent_at AS contract_sent_at, k.opens AS contract_opens,
    k.signed_at AS contract_signed_at,
    (SELECT b.title FROM blockers b WHERE b.clinic_id = c.id AND b.resolved_at IS NULL
     ORDER BY b.raised_at DESC, b.id DESC LIMIT 1) AS blocker_title
  FROM clinics c LEFT JOIN contracts k ON k.clinic_id = c.id`;

export function getClinicRow({ db }: Context, id: string): ClinicRow {
  const row = db.prepare('SELECT * FROM clinics WHERE id = ?').get(id) as ClinicRow | undefined;
  if (!row) throw new HttpError(404, 'That clinic is not on the board.');
  return row;
}

/** The figures, on one line. Null until somebody has asked for them. */
function factsLine(row: CardRow): string | null {
  const clients = row.clients === null ? null : `${row.clients} clients`;
  const signed = row.contract_signed_at && `signed ${shortDate(row.contract_signed_at)}`;
  let parts = [
    clients,
    row.bcba === null ? null : `${row.bcba} BCBA`,
    row.rbt === null ? null : `${row.rbt} RBT`,
    row.current_system && `on ${row.current_system}`,
  ];
  if (row.stage === STAGE.closedWon) parts = [clients, signed, row.outcome_note];
  if (row.stage === STAGE.closedLost) parts = [clients, row.outcome_note];
  return parts.filter(Boolean).join(' · ') || null;
}

/** The single most important thing to say about a clinic, worst first. */
function cardFlag(row: CardRow, now: Date): Flag | null {
  const { stage } = row;
  if (stage === STAGE.closedLost) {
    if (!row.revisit_on) return null;
    const when = new Date(`${row.revisit_on}T00:00`).toLocaleDateString('en-US', {
      month: 'short',
      year: 'numeric',
    });
    return { tone: 'grey', text: `Revisit ${when} — comes back on its own` };
  }
  if (isClosed(stage)) return null;
  if (ownerRole(stage) === 'AE' && !row.ae_id) {
    return { tone: 'amber', text: 'In the AE lane with no account owner' };
  }
  if (row.blocker_title) return { tone: 'amber', text: row.blocker_title };
  if (row.contract_signed_at) return { tone: 'green', text: 'Contract signed — ready to mark won' };
  if (row.contract_sent_at && row.contract_opens === 0) {
    const days = daysBetween(row.contract_sent_at, now);
    if (days > STAGES[STAGE.sentContract].clockDays) {
      return { tone: 'red', text: `Contract sent ${days} days ago · never opened` };
    }
  }
  return null;
}

function toCard(row: CardRow, now: Date): ClinicCard {
  const facts = factsLine(row);
  const place = [row.city, row.state].filter(Boolean).join(', ') || 'Location unknown';
  return {
    id: row.id,
    name: row.name,
    geo: row.sites > 1 ? `${place} · ${row.sites} sites` : place,
    contactName: row.contact_name,
    source: row.source,
    stage: row.stage,
    days: daysBetween(row.stage_entered_at, now),
    sdr: row.sdr_id,
    ae: row.ae_id,
    quote: facts ? null : row.quote,
    facts,
    flag: cardFlag(row, now),
  };
}

export function listCards({ db, now }: Context): ClinicCard[] {
  const at = now();
  const rows = db
    .prepare(`${CARD_QUERY} ORDER BY c.stage_entered_at, c.created_at, c.name`)
    .all() as unknown as CardRow[];
  return rows.map((row) => toCard(row, at));
}

export function getClinic(ctx: Context, id: string): ClinicDetail {
  const { db, now } = ctx;
  const row = db.prepare(`${CARD_QUERY} WHERE c.id = ?`).get(id) as CardRow | undefined;
  if (!row) throw new HttpError(404, 'That clinic is not on the board.');

  const blocker = db
    .prepare(
      `SELECT id, title, body, raised_by AS raisedBy, raised_at AS raisedAt FROM blockers
       WHERE clinic_id = ? AND resolved_at IS NULL ORDER BY raised_at DESC, id DESC LIMIT 1`,
    )
    .get(id) as Omit<Blocker, 'days'> | undefined;

  return {
    ...toCard(row, now()),
    quote: row.quote,
    city: row.city,
    state: row.state,
    sites: row.sites,
    createdAt: row.created_at,
    demoBookedAt: row.demo_booked_at,
    figures: {
      clients: row.clients,
      bcba: row.bcba,
      rbt: row.rbt,
      system: row.current_system,
    },
    funders: JSON.parse(row.funders) as string[],
    nextStep: row.next_step,
    revisitOn: row.revisit_on,
    contact: {
      name: row.contact_name,
      title: row.contact_title,
      email: row.email,
      phone: row.phone,
      smsConsent: row.sms_consent_at !== null,
    },
    blocker: blocker ? { ...blocker, days: daysBetween(blocker.raisedAt, now()) } : null,
    contract: getContract(ctx, id),
    activity: db
      .prepare(
        `SELECT id, kind, title, body, link, at FROM activities
         WHERE clinic_id = ? ORDER BY at DESC, id DESC`,
      )
      .all(id) as unknown as Activity[],
  };
}

/** Moves a clinic and restarts its clock. Reports whether the new lane has nobody accountable. */
export function moveClinic(ctx: Context, id: string, stage: number): { needsOwner: boolean } {
  return transaction(ctx.db, () => {
    const row = getClinicRow(ctx, id);
    if (row.stage === stage) return { needsOwner: false };

    const now = ctx.now();
    const booked = !row.demo_booked_at && stage === STAGE.demoScheduled;
    ctx.db
      .prepare(
        `UPDATE clinics SET stage = ?, stage_entered_at = ?, demo_booked_at = ?,
           revisit_on = NULL, outcome_note = NULL WHERE id = ?`,
      )
      .run(stage, now.toISOString(), booked ? now.toISOString() : row.demo_booked_at, id);

    const days = daysBetween(row.stage_entered_at, now);
    logActivity(ctx, id, {
      kind: 'stage',
      title: `Moved to ${STAGES[stage]!.name}`,
      body: `After ${days} ${days === 1 ? 'day' : 'days'} in ${STAGES[row.stage]!.name}.`,
    });

    const crossed = ownerRole(row.stage) !== ownerRole(stage);
    return {
      needsOwner:
        crossed && !isClosed(stage) && needsOwner({ stage, sdr: row.sdr_id, ae: row.ae_id }),
    };
  });
}

export function setRevisit(ctx: Context, id: string, date: string | null): void {
  const row = getClinicRow(ctx, id);
  if (row.stage !== STAGE.closedLost) {
    throw new HttpError(409, 'Only a Closed Lost clinic can have a revisit date.');
  }
  if (date && date <= isoDate(ctx.now())) throw new HttpError(422, 'Pick a date after today.');
  ctx.db.prepare('UPDATE clinics SET revisit_on = ? WHERE id = ?').run(date, id);
}

export function addNote(
  ctx: Context,
  id: string,
  note: { title: string; body: string; blocking: boolean },
): void {
  transaction(ctx.db, () => {
    getClinicRow(ctx, id);
    const author = getRep(ctx, ctx.me).name;
    if (note.blocking) {
      ctx.db
        .prepare(
          `INSERT INTO blockers (clinic_id, title, body, raised_by, raised_at)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(id, note.title, note.body, author, ctx.now().toISOString());
    }
    logActivity(ctx, id, {
      kind: 'note',
      title: note.blocking ? `Holding it up: ${note.title}` : note.title,
      body: note.body ? `${note.body}\n— ${author}` : `— ${author}`,
    });
  });
}

export function resolveBlocker(ctx: Context, id: string, blockerId: number): void {
  transaction(ctx.db, () => {
    const blocker = ctx.db
      .prepare(
        `UPDATE blockers SET resolved_at = ?
         WHERE id = ? AND clinic_id = ? AND resolved_at IS NULL RETURNING title`,
      )
      .get(ctx.now().toISOString(), blockerId, id) as { title: string } | undefined;
    if (!blocker) throw new HttpError(404, 'That was already resolved.');
    logActivity(ctx, id, {
      kind: 'note',
      title: `Resolved: ${blocker.title}`,
      body: `— ${getRep(ctx, ctx.me).name}`,
    });
  });
}

const optionalText = z
  .string()
  .trim()
  .max(200)
  .transform((value) => value || null);
const optionalCount = z.number().int().min(0).max(100_000).nullable();

export const detailsSchema = z.object({
  contactName: optionalText,
  contactTitle: optionalText,
  email: optionalText,
  phone: optionalText,
  sites: z.number().int().min(1).max(1000),
  clients: optionalCount,
  bcba: optionalCount,
  rbt: optionalCount,
  system: optionalText,
  funders: z.array(z.string().trim().min(1).max(80)).max(30),
  nextStep: optionalText,
});

export function updateDetails(
  ctx: Context,
  id: string,
  input: z.infer<typeof detailsSchema>,
): void {
  const row = getClinicRow(ctx, id);
  const email = input.email?.toLowerCase() ?? null;
  const phone = input.phone ? normalizePhone(input.phone) : null;
  const errors: Record<string, string> = {};
  if (email && !isEmail(email)) errors.email = 'That is not an email address';
  if (phone === undefined) errors.phone = 'That is not a ten-digit US number';
  if (Object.keys(errors).length > 0) throw new HttpError(422, 'Some fields need fixing.', errors);

  // Consent belongs to the number, and an opt-in link to the inbox it was sent to.
  const samePhone = phone === row.phone;
  const sameContact = samePhone && email === row.email;
  ctx.db
    .prepare(
      `UPDATE clinics SET contact_name = ?, contact_title = ?, email = ?, phone = ?, sites = ?,
         clients = ?, bcba = ?, rbt = ?, current_system = ?, funders = ?, next_step = ?,
         sms_consent_at = ?, sms_consent_source = ?, opt_in_token = ?, opt_in_requested_at = ?
       WHERE id = ?`,
    )
    .run(
      input.contactName,
      input.contactTitle,
      email,
      phone ?? null,
      input.sites,
      input.clients,
      input.bcba,
      input.rbt,
      input.system,
      JSON.stringify(input.funders),
      input.nextStep,
      samePhone ? row.sms_consent_at : null,
      samePhone ? row.sms_consent_source : null,
      sameContact ? row.opt_in_token : null,
      sameContact ? row.opt_in_requested_at : null,
      id,
    );
}
