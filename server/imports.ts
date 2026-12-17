import { randomUUID } from 'node:crypto';
import { firstName } from '../shared/domain.ts';
import type { ImportPreview, ImportRow } from '../shared/types.ts';
import { logActivity, type Context } from './context.ts';
import { transaction } from './db.ts';
import { HttpError } from './errors.ts';
import { findDuplicate, insertClinic, nameKey, validateIntake, type Intake } from './intake.ts';
import { deliver } from './outbox.ts';
import { rotation } from './rotation.ts';
import { readSheet, writeSheet, type SheetRow } from './sheet.ts';
import { shortDate } from './time.ts';

interface CheckedRow {
  row: ImportRow;
  intake: Intake;
}

/** Checks every row against the rules, the board, and the rows above it. */
function checkRows(ctx: Context, rows: SheetRow[]): CheckedRow[] {
  const seen = new Map<string, { row: number; state: string | null }[]>();

  return rows.map(({ row, input }) => {
    const { value, errors } = validateIntake(input);
    const result = (status: ImportRow['status'], note: string): CheckedRow => ({
      intake: value,
      row: {
        row,
        status,
        note,
        name: value.name || '—',
        where: [value.city, [value.state, value.postcode].filter(Boolean).join(' ')]
          .filter(Boolean)
          .join(', '),
        source: input.source?.trim() || '—',
        badSource: Boolean(errors.source),
      },
    });

    if (!value.name) errors.name = 'Column A is blank — every clinic needs a name';
    const problems = Object.values(errors);
    if (problems.length > 0) return result('invalid', problems.join(' · '));

    const onBoard = findDuplicate(ctx, value);
    if (onBoard) {
      return result('duplicate', `Already on the board since ${shortDate(onBoard.created_at)}`);
    }

    const key = nameKey(value.name);
    const namesakes = seen.get(key) ?? [];
    const earlier = namesakes.find((n) => !n.state || !value.state || n.state === value.state);
    if (earlier) return result('duplicate', `Same clinic as row ${earlier.row}`);
    seen.set(key, [...namesakes, { row, state: value.state }]);

    return result(
      'ready',
      value.postcode?.startsWith('0') ? 'Ready · postcode kept its leading zero' : 'Ready',
    );
  });
}

export function previewImport(ctx: Context, filename: string, file: Buffer): ImportPreview {
  const sheetRows = readSheet(file);
  const rows = checkRows(ctx, sheetRows).map((checked) => checked.row);
  const id = randomUUID();
  ctx.db
    .prepare('INSERT INTO imports (id, filename, rows, created_at) VALUES (?, ?, ?, ?)')
    .run(id, filename, JSON.stringify(sheetRows), ctx.now().toISOString());

  const count = (status: ImportRow['status']) => rows.filter((r) => r.status === status).length;
  return {
    id,
    filename,
    rows,
    ready: count('ready'),
    duplicates: count('duplicate'),
    invalid: count('invalid'),
    splitAcross: rotation(ctx, 'SDR').map((rep) => firstName(rep.name)),
  };
}

function loadImport({ db }: Context, id: string) {
  const batch = db
    .prepare('SELECT filename, rows, committed_at FROM imports WHERE id = ?')
    .get(id) as { filename: string; rows: string; committed_at: string | null } | undefined;
  if (!batch) throw new HttpError(404, 'That upload has gone. Choose the file again.');
  return { ...batch, rows: JSON.parse(batch.rows) as SheetRow[] };
}

export function failedRowsSheet(ctx: Context, id: string): Buffer {
  const { rows } = loadImport(ctx, id);
  const failed = checkRows(ctx, rows).flatMap(({ row }, index) =>
    row.status === 'invalid' ? [{ input: rows[index]!.input, reason: row.note }] : [],
  );
  if (failed.length === 0) throw new HttpError(404, 'No rows failed in that upload.');
  return writeSheet(failed);
}

/**
 * Imports every row that is still clean, then deals them round-robin across available SDRs.
 * Dealing, rather than least-loaded each time, keeps a big sheet from landing on one rep.
 */
export function commitImport(ctx: Context, id: string): { imported: number } {
  return transaction(ctx.db, () => {
    const batch = loadImport(ctx, id);
    if (batch.committed_at) throw new HttpError(409, 'That sheet has already been imported.');

    const ready = checkRows(ctx, batch.rows).filter(({ row }) => row.status === 'ready');
    if (ready.length === 0) throw new HttpError(409, 'There are no new clinics left to import.');

    const sdrs = rotation(ctx, 'SDR');
    const dealt = new Map<string, string[]>();
    const setOwner = ctx.db.prepare('UPDATE clinics SET sdr_id = ? WHERE id = ?');

    ready.forEach(({ intake }, index) => {
      const clinicId = insertClinic(ctx, intake, `Imported from ${batch.filename}.`);
      const sdr = sdrs[index % sdrs.length];
      if (!sdr) return;
      setOwner.run(sdr.id, clinicId);
      logActivity(ctx, clinicId, {
        kind: 'owner',
        title: `SDR assigned: ${sdr.name}`,
        body: 'Dealt by the rotation.',
      });
      dealt.set(sdr.id, [...(dealt.get(sdr.id) ?? []), intake.name]);
    });

    for (const sdr of sdrs) {
      const names = dealt.get(sdr.id);
      if (!names) continue;
      deliver(ctx, {
        clinicId: null,
        channel: 'email',
        recipient: sdr.email,
        sender: 'board@therapz.com',
        subject: `${names.length} new in your Inquiry column`,
        body: names.join('\n'),
      });
    }

    ctx.db
      .prepare('UPDATE imports SET committed_at = ? WHERE id = ?')
      .run(ctx.now().toISOString(), id);
    return { imported: ready.length };
  });
}
