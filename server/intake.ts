import { randomUUID } from 'node:crypto';
import { SOURCES, type Source, type TemplateField } from '../shared/domain.ts';
import type { RowInput } from '../shared/types.ts';
import { logActivity, type Context } from './context.ts';
import { HttpError } from './errors.ts';
import { isState, shortDate } from './time.ts';

export interface Intake {
  name: string;
  city: string | null;
  state: string | null;
  postcode: string | null;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  source: Source;
  funders: string[];
  notes: string | null;
}

export type FieldErrors = Partial<Record<TemplateField, string>>;

/** US numbers in any layout, as E.164. Undefined when it is not a ten-digit number. */
export function normalizePhone(raw: string): string | undefined {
  if (/[a-z]/i.test(raw)) return undefined;
  const digits = raw.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  return /^[2-9]\d{9}$/.test(digits) ? `+1${digits}` : undefined;
}

export const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

/** One validator for the form and the sheet, so the two can never disagree. */
export function validateIntake(input: RowInput): { value: Intake; errors: FieldErrors } {
  const text = (field: TemplateField) => input[field]?.trim() || null;
  const errors: FieldErrors = {};

  const name = text('name');
  if (!name) errors.name = 'Every clinic needs a name';
  else if (name.length > 120) errors.name = 'Clinic name is over 120 characters';

  const rawSource = text('source');
  const source = SOURCES.find((s) => s.toLowerCase() === rawSource?.toLowerCase());
  if (!rawSource) errors.source = `Source is blank — use ${SOURCES.join(', ')}`;
  else if (!source) errors.source = `“${rawSource}” is not one of the five sources`;

  const state = text('state')?.toUpperCase() ?? null;
  if (state && !isState(state)) errors.state = `“${state}” is not a two-letter state`;

  // Excel drops the leading zero when a postcode was typed as a number.
  const rawPostcode = text('postcode');
  const postcode =
    rawPostcode && /^\d{3,4}$/.test(rawPostcode) ? rawPostcode.padStart(5, '0') : rawPostcode;
  if (postcode && !/^\d{5}(-\d{4})?$/.test(postcode)) {
    errors.postcode = `“${postcode}” is not a five-digit postcode`;
  }

  const email = text('email')?.toLowerCase() ?? null;
  if (email && !isEmail(email)) errors.email = `“${email}” is not an email address`;

  const rawPhone = text('phone');
  const phone = rawPhone ? normalizePhone(rawPhone) : null;
  if (phone === undefined) errors.phone = `“${rawPhone}” is not a ten-digit US number`;

  return {
    value: {
      name: name ?? '',
      city: text('city'),
      state,
      postcode,
      contactName: text('contactName'),
      email,
      phone: phone ?? null,
      source: source ?? 'Website',
      funders: (text('funders') ?? '')
        .split(';')
        .map((funder) => funder.trim())
        .filter(Boolean),
      notes: text('notes'),
    },
    errors,
  };
}

export const nameKey = (name: string) =>
  name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^\p{L}\p{N}]/gu, '');

/** Same name in the same state. A missing state on either side counts as a match. */
export function findDuplicate(
  { db }: Context,
  clinic: { name: string; state: string | null },
): { created_at: string } | undefined {
  return db
    .prepare(
      `SELECT created_at FROM clinics
       WHERE name_key = ? AND (state IS NULL OR ? IS NULL OR state = ?) LIMIT 1`,
    )
    .get(nameKey(clinic.name), clinic.state, clinic.state) as { created_at: string } | undefined;
}

export function insertClinic(ctx: Context, intake: Intake, origin: string): string {
  const id = randomUUID();
  const now = ctx.now().toISOString();
  ctx.db
    .prepare(
      `INSERT INTO clinics (id, name, name_key, city, state, postcode, source, funders, quote,
         contact_name, email, phone, stage_entered_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      intake.name,
      nameKey(intake.name),
      intake.city,
      intake.state,
      intake.postcode,
      intake.source,
      JSON.stringify(intake.funders),
      intake.notes,
      intake.contactName,
      intake.email,
      intake.phone,
      now,
      now,
    );
  logActivity(ctx, id, { kind: 'stage', title: 'Added to Inquiry', body: origin });
  return id;
}

export function createClinic(ctx: Context, input: RowInput): string {
  const { value, errors } = validateIntake(input);
  if (Object.keys(errors).length > 0) {
    throw new HttpError(422, 'Some fields need fixing.', errors);
  }
  const existing = findDuplicate(ctx, value);
  if (existing) {
    const message = `Already on the board since ${shortDate(existing.created_at)}`;
    throw new HttpError(409, message, { name: message });
  }
  return insertClinic(ctx, value, 'Entered by hand.');
}
