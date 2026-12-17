import * as XLSX from 'xlsx';
import { MAX_IMPORT_ROWS, TEMPLATE_COLUMNS } from '../shared/domain.ts';
import type { RowInput } from '../shared/types.ts';
import { HttpError } from './errors.ts';

const HEADERS: string[] = TEMPLATE_COLUMNS.map((column) => column.header);
/** The extra column on a "failed rows" sheet. Accepted on the way back in, and ignored. */
const REASON_HEADER = 'What to fix';
/** Columns Excel would otherwise turn into numbers, losing leading zeros. */
const TEXT_COLUMNS = TEMPLATE_COLUMNS.flatMap((column, index) =>
  column.field === 'postcode' || column.field === 'phone' ? [index] : [],
);
const WIDTHS = [30, 18, 8, 12, 24, 30, 18, 12, 28, 44, 48];

export interface SheetRow {
  /** Row number as the person sees it in Excel. */
  row: number;
  input: RowInput;
}

function assertHeaders(found: string[]): void {
  const actual = found.map((cell) => cell.trim());
  while (actual.at(-1) === '') actual.pop();
  if (actual.length === HEADERS.length + 1 && actual.at(-1) === REASON_HEADER) actual.pop();

  for (let i = 0; i < Math.max(HEADERS.length, actual.length); i++) {
    if (actual[i] === HEADERS[i]) continue;
    const column = XLSX.utils.encode_col(i);
    const got = actual[i] ? `“${actual[i]}”` : 'blank';
    const problem = HEADERS[i]
      ? `Column ${column} should be “${HEADERS[i]}” but is ${got}.`
      : `Column ${column} (${got}) is not part of the template.`;
    throw new HttpError(422, `${problem} No rows were read.`);
  }
}

export function readSheet(file: Buffer): SheetRow[] {
  // Without this check SheetJS would read any text file as a one-column CSV.
  const isZip = file.subarray(0, 2).toString('latin1') === 'PK';
  const isOle = file.subarray(0, 4).toString('hex') === 'd0cf11e0';
  if (!isZip && !isOle) throw new HttpError(415, 'That file is not an .xlsx or .xls workbook.');

  let cells: string[][];
  try {
    const book = XLSX.read(file, { type: 'buffer' });
    const sheet = book.Sheets[book.SheetNames[0]!]!;
    // Read from A1 whatever the used range says, so row numbers match what Excel shows.
    const range = XLSX.utils.decode_range(sheet['!ref'] ?? 'A1');
    range.s = { r: 0, c: 0 };
    cells = XLSX.utils
      .sheet_to_json<unknown[]>(sheet, { header: 1, defval: '', blankrows: true, range })
      .map((row) => row.map(String));
  } catch {
    throw new HttpError(422, 'That workbook could not be opened. It may be damaged or encrypted.');
  }

  assertHeaders(cells[0] ?? []);

  const rows = cells
    .map((values, index) => ({
      row: index + 1,
      input: Object.fromEntries(
        TEMPLATE_COLUMNS.map(({ field }, column) => [field, (values[column] ?? '').trim()]),
      ) as RowInput,
    }))
    .slice(1)
    .filter(({ input }) => Object.values(input).some(Boolean));

  if (rows.length === 0) {
    throw new HttpError(422, 'The template is there, but no rows are filled in.');
  }
  if (rows.length > MAX_IMPORT_ROWS) {
    const [got, limit] = [rows.length, MAX_IMPORT_ROWS].map((n) => n.toLocaleString('en-US'));
    throw new HttpError(422, `That sheet has ${got} rows. The limit is ${limit}.`);
  }
  return rows;
}

/** A workbook in the template's shape. Failed rows carry their reason in an eleventh column. */
export function writeSheet(rows: { input: RowInput; reason?: string }[]): Buffer {
  const withReason = rows.some((row) => row.reason);
  const sheet = XLSX.utils.aoa_to_sheet([
    [...HEADERS, ...(withReason ? [REASON_HEADER] : [])],
    ...rows.map(({ input, reason }) => [
      ...TEMPLATE_COLUMNS.map(({ field }) => input[field] ?? ''),
      ...(withReason ? [reason ?? ''] : []),
    ]),
  ]);

  // Format the text columns all the way down, so a typed 02134 stays 02134.
  for (const c of TEXT_COLUMNS) {
    for (let r = 1; r <= MAX_IMPORT_ROWS; r++) {
      const address = XLSX.utils.encode_cell({ r, c });
      sheet[address] = { t: 's', v: sheet[address]?.v ?? '', z: '@' };
    }
  }
  sheet['!ref'] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: MAX_IMPORT_ROWS, c: HEADERS.length - (withReason ? 0 : 1) },
  });
  sheet['!cols'] = WIDTHS.map((wch) => ({ wch }));

  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Clinics');
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx', compression: true }) as Buffer;
}
