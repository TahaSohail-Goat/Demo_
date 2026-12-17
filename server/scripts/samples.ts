/** Writes the example sheets in samples/, one for each outcome of a bulk import. */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as XLSX from 'xlsx';
import { TEMPLATE_COLUMNS, type TemplateField } from '../../shared/domain.ts';
import type { RowInput } from '../../shared/types.ts';
import { writeSheet } from '../sheet.ts';

const FIELDS: TemplateField[] = TEMPLATE_COLUMNS.map((column) => column.field);
const row = (line: string): { input: RowInput } => {
  const values = line.split('|');
  return { input: Object.fromEntries(FIELDS.map((field, i) => [field, values[i] ?? ''])) };
};
const save = (name: string, file: Buffer) =>
  writeFileSync(resolve(import.meta.dirname, '../../samples', name), file);

const cedar =
  'Cedar Grove Behavioral|Bothell|WA|98011|Lena Voss|lena@cedargrove.com|425-555-0111|Facebook|Premera; Molina|Scheduling lives in a group chat';
const rainier =
  'Rainier Youth ABA|Kent|WA|98032|Omar Aziz|omar@rainieryouth.com|(253) 555-0122|Indeed||Hiring two BCBAs';

save(
  '1-problems-found.xlsx',
  writeSheet(
    [
      cedar,
      rainier,
      'Coastal Behavior Group|Salem|OR|97301|Theo Lindqvist|theo@coastalbehavior.com||Referral||',
      '|Vancouver|WA|98660|Kim Doyle|kim@example.com||Website||',
      'Willow Creek Behavioral|Yakima|WA|98901|Ana Soto|ana@willowcreek.com|509 555 0144|LinkedIn||',
    ].map(row),
  ),
);
save(
  '2-clean-file.xlsx',
  writeSheet(
    [
      cedar,
      rainier,
      'Trailhead Therapy|Bend|OR|97701|Jules Park|jules@trailhead.com|541.555.0133|Referral|OHP|',
      'Harborview Pediatric|Boston|MA|02134|Nina Rossi|nina@harborview.org|617 555 0155|Website||',
      'Willow Creek Behavioral|Yakima|WA|98901|Ana Soto|ana@willowcreek.com|509 555 0144|Indeed||',
    ].map(row),
  ),
);

const book = XLSX.utils.book_new();
const headers = TEMPLATE_COLUMNS.map(({ header }) => (header === 'City' ? 'Town' : header));
XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([headers, cedar.split('|')]), 'Clinics');
save('3-renamed-column.xlsx', XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer);
