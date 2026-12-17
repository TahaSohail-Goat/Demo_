import type { AddressInfo } from 'node:net';
import { after, before } from 'node:test';
import * as XLSX from 'xlsx';
import { createApp } from '../../server/app.ts';
import type { Context } from '../../server/context.ts';
import { openDatabase } from '../../server/db.ts';
import { seed } from '../../server/seed.ts';
import { TEMPLATE_COLUMNS } from '../../shared/domain.ts';

/** 11:00 AM on a Thursday in Seattle: texting hours everywhere in the lower 48. */
export const MIDDAY = new Date('2026-12-17T19:00:00Z');
/** 10:00 PM the same day in Seattle. */
export const NIGHT = new Date('2026-12-18T06:00:00Z');

/** A seeded app on a real port, with a clock the test controls. */
export function useApp() {
  let clock = MIDDAY;
  const ctx: Context = { db: openDatabase(':memory:'), now: () => clock, me: 'MR' };
  let close: () => void;
  let origin: string;

  before(async () => {
    seed(ctx);
    const server = createApp(ctx).listen(0, '127.0.0.1');
    await new Promise((ready) => server.once('listening', ready));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    close = () => {
      server.closeAllConnections();
      server.close();
    };
  });
  after(() => {
    close();
    ctx.db.close();
  });

  async function call(method: string, path: string, body?: unknown, headers = {}) {
    const isFile = body instanceof Uint8Array;
    const type = isFile ? 'application/octet-stream' : 'application/json';
    const res = await fetch(`${origin}/api${path}`, {
      method,
      headers: { 'Content-Type': type, ...headers },
      ...(body !== undefined && { body: isFile ? new Blob([body.slice()]) : JSON.stringify(body) }),
    });
    const text = await res.text();
    // Bodies are asserted on field by field, so a loose type keeps the tests readable.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { status: res.status, body: (text.startsWith('{') ? JSON.parse(text) : text) as any };
  }

  return {
    ctx,
    reset: () => {
      clock = MIDDAY;
      seed(ctx);
    },
    setClock: (at: Date) => {
      clock = at;
    },
    get: (path: string) => call('GET', path),
    post: (path: string, body?: unknown, headers?: object) => call('POST', path, body, headers),
    put: (path: string, body: unknown) => call('PUT', path, body),
    download: async (path: string) =>
      Buffer.from(await (await fetch(`${origin}/api${path}`)).arrayBuffer()),
    /** Uploads rows under the template's headers, or under `headers` when given. */
    upload: (rows: unknown[][], headers: string[] = TEMPLATE_COLUMNS.map((c) => c.header)) =>
      call('POST', '/imports?filename=list.xlsx', workbook([headers, ...rows])),
  };
}

export function workbook(rows: unknown[][], bookType: XLSX.BookType = 'xlsx'): Buffer {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), 'Sheet1');
  return XLSX.write(book, { type: 'buffer', bookType }) as Buffer;
}

export function sheetRows(file: Buffer): string[][] {
  const book = XLSX.read(file, { type: 'buffer' });
  return XLSX.utils.sheet_to_json<string[]>(book.Sheets[book.SheetNames[0]!]!, {
    header: 1,
    defval: '',
  });
}
