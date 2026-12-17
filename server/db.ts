import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type Db = DatabaseSync;

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS reps (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    role TEXT NOT NULL CHECK (role IN ('SDR', 'AE')),
    color TEXT NOT NULL,
    back_on TEXT
  );

  CREATE TABLE IF NOT EXISTS clinics (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    name_key TEXT NOT NULL,
    city TEXT,
    state TEXT,
    postcode TEXT,
    sites INTEGER NOT NULL DEFAULT 1,
    source TEXT NOT NULL,
    funders TEXT NOT NULL DEFAULT '[]',
    quote TEXT,
    contact_name TEXT,
    contact_title TEXT,
    email TEXT,
    phone TEXT,
    sms_consent_at TEXT,
    sms_consent_source TEXT,
    opt_in_token TEXT UNIQUE,
    opt_in_requested_at TEXT,
    clients INTEGER,
    bcba INTEGER,
    rbt INTEGER,
    current_system TEXT,
    next_step TEXT,
    outcome_note TEXT,
    stage INTEGER NOT NULL DEFAULT 0 CHECK (stage BETWEEN 0 AND 9),
    stage_entered_at TEXT NOT NULL,
    demo_booked_at TEXT,
    revisit_on TEXT,
    sdr_id TEXT REFERENCES reps(id),
    ae_id TEXT REFERENCES reps(id),
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS clinics_name_key ON clinics(name_key);

  CREATE TABLE IF NOT EXISTS blockers (
    id INTEGER PRIMARY KEY,
    clinic_id TEXT NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    raised_by TEXT NOT NULL,
    raised_at TEXT NOT NULL,
    resolved_at TEXT
  );
  CREATE INDEX IF NOT EXISTS blockers_clinic ON blockers(clinic_id);

  CREATE TABLE IF NOT EXISTS contracts (
    clinic_id TEXT PRIMARY KEY REFERENCES clinics(id) ON DELETE CASCADE,
    token TEXT NOT NULL UNIQUE,
    sent_at TEXT NOT NULL,
    opens INTEGER NOT NULL DEFAULT 0,
    last_opened_at TEXT,
    signed_at TEXT,
    signed_name TEXT
  );

  CREATE TABLE IF NOT EXISTS activities (
    id INTEGER PRIMARY KEY,
    clinic_id TEXT NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT,
    link TEXT,
    at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS activities_clinic ON activities(clinic_id, at);

  CREATE TABLE IF NOT EXISTS outbox (
    id INTEGER PRIMARY KEY,
    clinic_id TEXT REFERENCES clinics(id) ON DELETE CASCADE,
    channel TEXT NOT NULL CHECK (channel IN ('sms', 'email')),
    recipient TEXT NOT NULL,
    sender TEXT NOT NULL,
    subject TEXT,
    body TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('queued', 'sent', 'cancelled')),
    send_at TEXT NOT NULL,
    sent_at TEXT
  );
  CREATE INDEX IF NOT EXISTS outbox_due ON outbox(status, send_at);

  CREATE TABLE IF NOT EXISTS imports (
    id TEXT PRIMARY KEY,
    filename TEXT NOT NULL,
    rows TEXT NOT NULL,
    created_at TEXT NOT NULL,
    committed_at TEXT
  );
`;

export function openDatabase(path: string): Db {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);
  return db;
}

/** Runs `work` atomically. Nested calls join the outer transaction. */
export function transaction<T>(db: Db, work: () => T): T {
  if (db.isTransaction) return work();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
