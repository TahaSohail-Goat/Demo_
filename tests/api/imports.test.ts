import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, it } from 'node:test';
import { TEMPLATE_COLUMNS } from '../../shared/domain.ts';
import type { ClinicCard, ImportRow } from '../../shared/types.ts';
import { sheetRows, useApp, workbook } from './harness.ts';

const app = useApp();
beforeEach(app.reset);

const HEADERS: string[] = TEMPLATE_COLUMNS.map((column) => column.header);
const row = (name: string, rest: Record<number, unknown> = {}): unknown[] =>
  Object.assign([name, 'Kent', 'WA', '98032', '', '', '', 'Indeed', '', ''], rest);
const sample = (name: string) => readFileSync(resolve(import.meta.dirname, '../../samples', name));
const statuses = (rows: ImportRow[]) => rows.map((r) => r.status);

describe('the template', () => {
  it('downloads with the ten columns in order and goes back in empty', async () => {
    const file = await app.download('/imports/template.xlsx');
    assert.deepEqual(sheetRows(file)[0], HEADERS);
    const res = await app.post('/imports?filename=t.xlsx', file);
    assert.equal(res.status, 422);
    assert.match(res.body.error, /no rows are filled in/);
  });

  it('refuses renamed, reordered, missing and extra columns before reading rows', async () => {
    const renamed = HEADERS.with(1, 'Town');
    assert.equal(
      (await app.upload([row('A')], renamed)).body.error,
      'Column B should be “City” but is “Town”. No rows were read.',
    );
    const swapped = HEADERS.with(0, HEADERS[1]!).with(1, HEADERS[0]!);
    assert.equal((await app.upload([row('A')], swapped)).status, 422);
    assert.equal((await app.upload([row('A')], HEADERS.slice(0, 9))).status, 422);
    assert.match(
      (await app.upload([row('A')], [...HEADERS, 'Fax'])).body.error,
      /Column K \(“Fax”\) is not part of the template/,
    );
  });

  it('refuses files that are not workbooks', async () => {
    const csv = Buffer.from(HEADERS.join(','));
    assert.equal((await app.post('/imports?filename=a.xlsx', csv)).status, 415);
    const broken = Buffer.from('PK not really a zip');
    assert.equal((await app.post('/imports?filename=a.xlsx', broken)).status, 422);
  });

  it('reads the older .xls format', async () => {
    const file = workbook([HEADERS, row('Old Format ABA')], 'biff8');
    const res = await app.post('/imports?filename=a.xls', file);
    assert.deepEqual(statuses(res.body.rows), ['ready']);
  });

  it('stops at 2,000 rows', async () => {
    const rows = Array.from({ length: 2001 }, (_, i) => row(`Clinic ${i}`));
    assert.match((await app.upload(rows)).body.error, /2,001 rows. The limit is 2,000/);
  });
});

describe('checking rows', () => {
  it('sorts the sample sheet the way the design shows it', async () => {
    const { body } = await app.post('/imports?filename=x.xlsx', sample('1-problems-found.xlsx'));
    assert.deepEqual([body.ready, body.duplicates, body.invalid], [2, 1, 2]);
    assert.deepEqual(statuses(body.rows), ['ready', 'ready', 'duplicate', 'invalid', 'invalid']);
    assert.deepEqual(
      body.rows.map((r: ImportRow) => r.row),
      [2, 3, 4, 5, 6],
    );
    assert.match(body.rows[2].note, /^Already on the board since/);
    assert.equal(body.rows[3].note, 'Column A is blank — every clinic needs a name');
    assert.equal(body.rows[4].note, '“LinkedIn” is not one of the five sources');
  });

  it('restores a postcode Excel stored as a number', async () => {
    const { body } = await app.upload([row('Harborview', { 2: 'MA', 3: 2134 })]);
    assert.equal(body.rows[0].where, 'Kent, MA 02134');
    assert.match(body.rows[0].note, /kept its leading zero/);
  });

  it('keeps real row numbers across blank lines and catches repeats in the sheet', async () => {
    const { body } = await app.upload([row('Twin Oaks'), [], row('TWIN OAKS!')]);
    assert.deepEqual(
      body.rows.map((r: ImportRow) => [r.row, r.status, r.note]),
      [
        [2, 'ready', 'Ready'],
        [4, 'duplicate', 'Same clinic as row 2'],
      ],
    );
  });

  it('lets two clinics share a name in different states', async () => {
    const { body } = await app.upload([row('Bright Steps ABA', { 2: 'OR' })]);
    assert.equal(body.ready, 1);
  });

  it('reports every problem in a row', async () => {
    const bad = row('Bad', { 2: 'Washington', 3: 'abc', 5: 'nope', 6: '12' });
    const { body } = await app.upload([bad]);
    assert.equal(body.rows[0].note.split(' · ').length, 4);
  });
});

describe('failed rows', () => {
  it('come back in the template with a reason, and can be fixed and re-uploaded', async () => {
    const first = await app.post('/imports?filename=x.xlsx', sample('1-problems-found.xlsx'));
    const file = await app.download(`/imports/${first.body.id}/failed.xlsx`);
    const rows = sheetRows(file).filter((r) => r.some(Boolean));
    assert.deepEqual(rows[0], [...HEADERS, 'What to fix']);
    assert.equal(rows.length, 3);
    assert.match(rows[2]![10]!, /LinkedIn/);

    rows[1]![0] = 'Fixed Clinic';
    rows[2]![7] = 'Referral';
    const again = await app.post('/imports?filename=fixed.xlsx', workbook(rows));
    assert.equal(again.body.ready, 2);
  });
});

describe('importing', () => {
  it('imports clean rows once, dealt three and two across the SDRs', async () => {
    const { body } = await app.post('/imports?filename=x.xlsx', sample('2-clean-file.xlsx'));
    assert.deepEqual([...body.splitAcross].sort(), ['Alex', 'Priya']);
    assert.deepEqual((await app.post(`/imports/${body.id}/commit`)).body, { imported: 5 });
    assert.equal((await app.post(`/imports/${body.id}/commit`)).status, 409);

    const { clinics } = (await app.get('/board')).body as { clinics: ClinicCard[] };
    const fresh = clinics.filter((c) => c.id.length === 36);
    assert.ok(fresh.every((c) => c.stage === 0 && c.days === 0));
    const dealt = ['AL', 'PT'].map((id) => fresh.filter((c) => c.sdr === id).length);
    assert.deepEqual(dealt.sort(), [2, 3]);
  });

  it('re-checks for duplicates at the moment of import', async () => {
    const [a, b] = [await app.upload([row('Race')]), await app.upload([row('Race')])];
    assert.equal((await app.post(`/imports/${a.body.id}/commit`)).status, 200);
    assert.equal((await app.post(`/imports/${b.body.id}/commit`)).status, 409);
  });
});

describe('adding one clinic', () => {
  it('lands in Inquiry, unowned, with tidy contact details', async () => {
    const res = await app.post('/clinics', {
      name: ' Harbor Light ABA ',
      state: 'ma',
      postcode: '02134',
      phone: '(617) 555-0101',
      source: 'Website',
      notes: 'Wants a demo',
    });
    assert.equal(res.status, 201);
    const clinic = (await app.get(`/clinics/${res.body.id}`)).body;
    assert.equal(clinic.name, 'Harbor Light ABA');
    assert.deepEqual([clinic.stage, clinic.sdr, clinic.quote], [0, null, 'Wants a demo']);
    assert.deepEqual([clinic.state, clinic.contact.phone], ['MA', '+16175550101']);
  });

  it('names the fields that need fixing, and refuses a duplicate', async () => {
    const bad = await app.post('/clinics', { name: '', source: 'LinkedIn' });
    assert.equal(bad.status, 422);
    assert.deepEqual(Object.keys(bad.body.fields), ['name', 'source']);
    const dup = await app.post('/clinics', { name: 'bright steps aba', source: 'Google' });
    assert.equal(dup.status, 409);
  });
});
