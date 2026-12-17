import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { test as base, expect, type Page } from '@playwright/test';

export const NIGHT = 'http://127.0.0.1:4200';
export const sample = (name: string) => resolve('samples', name);

/** Every test starts from the seeded board and fails on any uncaught page error. */
export const test = base.extend<{ cleanBoard: void }>({
  cleanBoard: [
    async ({ page }, use) => {
      for (const name of ['day', 'night']) {
        execFileSync(process.execPath, ['server/scripts/reset.ts'], {
          env: { ...process.env, DATABASE_PATH: `data/e2e-${name}.db` },
        });
      }
      const errors: Error[] = [];
      page.on('pageerror', (error) => errors.push(error));
      await use();
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

export const column = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
export const tile = (page: Page, name: string) =>
  page.getByRole('article').filter({ has: page.getByRole('heading', { name }) });
export const dialog = (page: Page) => page.getByRole('dialog');

export { expect };
