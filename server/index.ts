import { createApp } from './app.ts';
import { config } from './config.ts';
import { getRep, type Context } from './context.ts';
import { openDatabase } from './db.ts';
import { runDueJobs } from './jobs.ts';
import { isEmpty, seed } from './seed.ts';

const ctx: Context = {
  db: openDatabase(config.databasePath),
  now: config.now,
  me: config.currentUser,
};
if (isEmpty(ctx)) seed(ctx);
getRep(ctx, ctx.me); // Fail at start-up, not on the first request, if CURRENT_USER is wrong.

function runJobs(): void {
  try {
    runDueJobs(ctx);
  } catch (error) {
    console.error('Background jobs failed', error);
  }
}
runJobs();
const jobs = setInterval(runJobs, 30_000);

const server = createApp(ctx).listen(config.port, config.host, (error) => {
  if (error) throw error;
  console.log(`Therapz CRM listening on http://${config.host}:${config.port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    clearInterval(jobs);
    server.close(() => {
      ctx.db.close();
      process.exit(0);
    });
    server.closeAllConnections();
  });
}
