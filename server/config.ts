import { z } from 'zod';

const env = z
  .object({
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    HOST: z.string().default('127.0.0.1'),
    DATABASE_PATH: z.string().default('data/therapz.db'),
    CURRENT_USER: z.string().default('MR'),
    CLOCK_OFFSET_HOURS: z.coerce.number().int().default(0),
  })
  .parse(process.env);

export const config = {
  port: env.PORT,
  host: env.HOST,
  databasePath: env.DATABASE_PATH,
  currentUser: env.CURRENT_USER,
  now: () => new Date(Date.now() + env.CLOCK_OFFSET_HOURS * 3_600_000),
};
