import { defineConfig } from '@playwright/test';

/** Hours to add so the app's clock reads the given UTC hour, whenever the tests run. */
const offsetTo = (utcHour: number) => String((utcHour - new Date().getUTCHours() + 24) % 24);

const server = (port: number, name: string, utcHour: number) => ({
  command: 'node server/index.ts',
  port,
  env: {
    PORT: String(port),
    DATABASE_PATH: `data/e2e-${name}.db`,
    CLOCK_OFFSET_HOURS: offsetTo(utcHour),
  },
});

export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1, // The tests share one database, put back before each of them.
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: 'http://127.0.0.1:4100',
    channel: 'chrome',
    viewport: { width: 1440, height: 980 },
    trace: 'retain-on-failure',
  },
  webServer: [
    server(4100, 'day', 19), // Late morning in Seattle.
    server(4200, 'night', 6), // Late evening in Seattle.
  ],
});
