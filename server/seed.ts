import type { Source } from '../shared/domain.ts';
import type { ActivityKind } from '../shared/types.ts';
import type { Context } from './context.ts';
import { transaction } from './db.ts';
import { nameKey } from './intake.ts';
import { DAY, isoDate, shortDate } from './time.ts';

interface SeedClinic {
  id: string;
  name: string;
  city: string;
  state: string;
  sites?: number;
  source: Source;
  stage: number;
  /** Days already spent in the stage. */
  days: number;
  /** Days since it first arrived. */
  age: number;
  sdr?: string;
  ae?: string;
  quote: string;
  contact: { name: string; title: string; email: string; phone: string; consent?: true };
  figures?: [clients: number, bcba: number, rbt: number, system: string];
  funders?: string[];
  nextStep?: string;
  outcome?: string;
  demoBooked?: number;
  revisitOn?: string;
  contract?: { sent: number; opens?: number; lastOpened?: number; signed?: number };
}

const REPS = [
  ['MR', 'Maya Reyes', 'maya@therapz.com', 'AE', '#6C00FF'],
  ['DK', 'Dev Kapoor', 'dev@therapz.com', 'AE', '#0E7C7B'],
  ['JW', 'Jon Weiss', 'jon@therapz.com', 'AE', '#1A5FA8'],
  ['AL', 'Alex Lund', 'alex@therapz.com', 'SDR', '#A85A00'],
  ['PT', 'Priya Tandon', 'priya@therapz.com', 'SDR', '#1A5FA8'],
] as const;

export function isEmpty({ db }: Context): boolean {
  return db.prepare('SELECT 1 FROM reps LIMIT 1').get() === undefined;
}

/** Replaces everything with the demo board. Dates are relative to now, so clocks stay true. */
export function seed(ctx: Context): void {
  const { db } = ctx;
  const now = ctx.now();
  const date = (days: number) => new Date(now.getTime() - days * DAY);
  const ago = (days: number) => date(days).toISOString();
  const on = (days: number) => shortDate(ago(days));

  const nextMonday = date(-((8 - now.getDay()) % 7 || 7));
  const revisit = new Date(now.getFullYear(), now.getMonth() + 5, 1);

  const clinics: SeedClinic[] = [
    {
      id: 'northgate',
      name: 'Northgate Behavior Partners',
      city: 'Shoreline',
      state: 'WA',
      sites: 2,
      source: 'Indeed',
      stage: 0,
      days: 5,
      age: 5,
      quote:
        'Posted 6 RBT and 1 BCBA roles in a month across two sites — they have outgrown something.',
      contact: {
        name: 'Renee Holloway',
        title: 'Operations Manager',
        email: 'renee@northgatebehavior.com',
        phone: '+12065550118',
      },
    },
    {
      id: 'soundbridge',
      name: 'Sound Bridge Therapy',
      city: 'Renton',
      state: 'WA',
      source: 'Facebook',
      stage: 0,
      days: 0,
      age: 0,
      quote: '“Drowning in paper session notes and our scheduler quit last month.”',
      contact: {
        name: 'Dana Whitfield',
        title: 'Clinic Director',
        email: 'dana@soundbridge.com',
        phone: '+14255550142',
        consent: true,
      },
    },
    {
      id: 'brightsteps',
      name: 'Bright Steps ABA',
      city: 'Tacoma',
      state: 'WA',
      source: 'Google',
      stage: 0,
      days: 1,
      age: 1,
      sdr: 'PT',
      quote: '“Looking for something our RBTs can actually use on an iPad.”',
      contact: {
        name: 'Marcus Bell',
        title: 'Owner',
        email: 'marcus@brightstepsaba.com',
        phone: '+12535550161',
      },
    },
    {
      id: 'cedarsummit',
      name: 'Cedar Summit ABA',
      city: 'Federal Way',
      state: 'WA',
      source: 'Indeed',
      stage: 1,
      days: 3,
      age: 7,
      sdr: 'AL',
      quote: 'Hiring a scheduler for the third time this year.',
      contact: {
        name: 'Hannah Ortiz',
        title: 'Office Manager',
        email: 'hannah@cedarsummitaba.com',
        phone: '+12535550127',
      },
      figures: [68, 5, 24, 'Sheets + Jane'],
      funders: ['Premera', 'Molina'],
      nextStep: 'Call back once their billing lead is in',
    },
    {
      id: 'coastal',
      name: 'Coastal Behavior Group',
      city: 'Salem',
      state: 'OR',
      sites: 2,
      source: 'Google',
      stage: 1,
      days: 6,
      age: 9,
      sdr: 'PT',
      quote: '“Rethink renewal is coming up and we want to compare.”',
      contact: {
        name: 'Theo Lindqvist',
        title: 'Chief Operating Officer',
        email: 'theo@coastalbehavior.com',
        phone: '+15035550139',
        consent: true,
      },
      figures: [96, 6, 26, 'Rethink'],
      funders: ['OHP', 'Moda'],
      nextStep: 'Find out the Rethink renewal date',
    },
    {
      id: 'anchorpoint',
      name: 'Anchor Point Behavioral',
      city: 'Spokane',
      state: 'WA',
      sites: 2,
      source: 'Referral',
      stage: 2,
      days: 2,
      age: 12,
      sdr: 'PT',
      ae: 'MR',
      quote: 'Referred by Wayfinder ABA.',
      contact: {
        name: 'Grace Okafor',
        title: 'Clinical Director',
        email: 'grace@anchorpointbehavioral.com',
        phone: '+15095550184',
        consent: true,
      },
      figures: [118, 8, 38, 'CentralReach'],
      funders: ['Premera', 'Regence', 'Coordinated Care'],
      nextStep: 'Demo with both site leads',
      demoBooked: 2,
    },
    {
      id: 'sunrise',
      name: 'Sunrise Spectrum Services',
      city: 'Reno',
      state: 'NV',
      source: 'Facebook',
      stage: 3,
      days: 10,
      age: 24,
      sdr: 'AL',
      quote: '“TheraNest was not built for ABA.”',
      contact: {
        name: 'Paul Reyna',
        title: 'Founder',
        email: 'paul@sunrisespectrum.com',
        phone: '+17755550106',
      },
      figures: [74, 5, 22, 'TheraNest'],
      funders: ['Nevada Medicaid'],
      nextStep: 'Needs an account executive to send pricing',
      demoBooked: 16,
    },
    {
      id: 'cascade',
      name: 'Cascade Autism Partners',
      city: 'Bellevue',
      state: 'WA',
      sites: 3,
      source: 'Website',
      stage: 4,
      days: 8,
      age: 30,
      sdr: 'PT',
      ae: 'MR',
      quote: '“Want one system across all three clinics.”',
      contact: {
        name: 'Irene Castellano',
        title: 'Executive Director',
        email: 'irene@cascadeautism.com',
        phone: '+14255550173',
        consent: true,
      },
      figures: [172, 11, 53, 'CentralReach'],
      funders: ['Premera', 'Aetna', 'Cigna'],
      nextStep: 'Send the migration timeline',
      demoBooked: 20,
    },
    {
      id: 'meridian',
      name: 'Meridian Behavior Health',
      city: 'Portland',
      state: 'OR',
      sites: 3,
      source: 'Referral',
      stage: 5,
      days: 5,
      age: 38,
      sdr: 'AL',
      ae: 'MR',
      quote: 'Referred by a former CentralReach admin.',
      contact: {
        name: 'Samir Haddad',
        title: 'Chief Executive',
        email: 'samir@meridianbh.com',
        phone: '+15035550195',
        consent: true,
      },
      figures: [236, 15, 73, 'CentralReach'],
      funders: ['OHP', 'Providence', 'Aetna'],
      nextStep: 'Agree the per-site price',
      demoBooked: 28,
    },
    {
      id: 'pugetsound',
      name: 'Puget Sound ABA Collective',
      city: 'Olympia',
      state: 'WA',
      sites: 2,
      source: 'Google',
      stage: 5,
      days: 12,
      age: 41,
      sdr: 'AL',
      ae: 'DK',
      quote: '“Catalyst is fine for data, hopeless for billing.”',
      contact: {
        name: 'Noor Farah',
        title: 'Managing Partner',
        email: 'noor@pugetsoundaba.com',
        phone: '+13605550150',
      },
      figures: [88, 6, 29, 'Catalyst'],
      funders: ['Molina', 'Regence'],
      nextStep: 'Partners vote on the annual plan',
      demoBooked: 30,
    },
    {
      id: 'evergreen',
      name: 'Evergreen Behavior Studio',
      city: 'Kirkland',
      state: 'WA',
      source: 'Facebook',
      stage: 6,
      days: 9,
      age: 45,
      sdr: 'AL',
      ae: 'DK',
      quote: '“We just need notes and scheduling to talk to each other.”',
      contact: {
        name: 'Sofia Marchetti',
        title: 'Owner',
        email: 'sofia@evergreenbehavior.com',
        phone: '+14255550153',
      },
      figures: [57, 4, 20, ''],
      funders: ['Premera'],
      nextStep: 'Find out whether the agreement reached Sofia',
      demoBooked: 33,
      contract: { sent: 9 },
    },
    {
      id: 'northstar',
      name: 'NorthStar Pediatric ABA',
      city: 'Sacramento',
      state: 'CA',
      sites: 3,
      source: 'Website',
      stage: 7,
      days: 4,
      age: 66,
      sdr: 'PT',
      ae: 'MR',
      quote: '“Looking to replace three tools with one.”',
      contact: {
        name: 'Dr. Luis Alvarez',
        title: 'Executive Director',
        email: 'lalvarez@northstaraba.org',
        phone: '+19165550172',
        consent: true,
      },
      figures: [310, 14, 106, ''],
      funders: ['Medi-Cal', 'Blue Shield', 'Kaiser'],
      nextStep: 'Answer on the 90-day export window',
      demoBooked: 60,
      contract: { sent: 7, opens: 2, lastOpened: 5 },
    },
    {
      id: 'wayfinder',
      name: 'Wayfinder ABA',
      city: 'Seattle',
      state: 'WA',
      sites: 2,
      source: 'Referral',
      stage: 8,
      days: 3,
      age: 70,
      sdr: 'AL',
      ae: 'MR',
      quote: 'Referred by their biller.',
      contact: {
        name: 'Joanna Pruitt',
        title: 'Clinic Director',
        email: 'joanna@wayfinderaba.com',
        phone: '+12065550131',
        consent: true,
      },
      figures: [140, 9, 46, 'CentralReach'],
      funders: ['Premera', 'Cigna'],
      outcome: `kickoff ${on(-17)}`,
      demoBooked: 50,
      contract: { sent: 8, opens: 1, lastOpened: 3, signed: 3 },
    },
    {
      id: 'kindred',
      name: 'Kindred Path Therapy',
      city: 'Vancouver',
      state: 'WA',
      source: 'Indeed',
      stage: 8,
      days: 5,
      age: 62,
      sdr: 'AL',
      ae: 'DK',
      quote: 'Two front-desk roles open at once.',
      contact: {
        name: 'Elliot Crane',
        title: 'Owner',
        email: 'elliot@kindredpath.com',
        phone: '+13605550119',
        consent: true,
      },
      figures: [44, 3, 15, 'Sheets'],
      funders: ['Molina'],
      outcome: 'training 2 of 3',
      demoBooked: 44,
      contract: { sent: 11, opens: 1, lastOpened: 5, signed: 5 },
    },
    {
      id: 'lakeside',
      name: 'Lakeside Behavioral',
      city: 'Bellingham',
      state: 'WA',
      sites: 2,
      source: 'Google',
      stage: 9,
      days: 40,
      age: 95,
      sdr: 'AL',
      ae: 'DK',
      quote: '“Contract with CentralReach ends this year.”',
      contact: {
        name: 'Beth Navarro',
        title: 'Operations Director',
        email: 'beth@lakesidebehavioral.com',
        phone: '+13605550166',
      },
      figures: [104, 7, 33, 'CentralReach'],
      funders: ['Regence'],
      outcome: 'renewed with CentralReach',
      demoBooked: 70,
      revisitOn: isoDate(revisit),
    },
  ];

  transaction(db, () => {
    db.exec(`DELETE FROM outbox; DELETE FROM activities; DELETE FROM contracts;
             DELETE FROM blockers; DELETE FROM imports; DELETE FROM clinics; DELETE FROM reps;`);

    const addRep = db.prepare(
      'INSERT INTO reps (id, name, email, role, color, back_on) VALUES (?, ?, ?, ?, ?, ?)',
    );
    for (const [id, name, email, role, color] of REPS) {
      addRep.run(id, name, email, role, color, id === 'JW' ? isoDate(nextMonday) : null);
    }

    const addClinic = db.prepare(
      `INSERT INTO clinics (id, name, name_key, city, state, sites, source, funders, quote,
         contact_name, contact_title, email, phone, sms_consent_at, sms_consent_source,
         clients, bcba, rbt, current_system, next_step, outcome_note, stage, stage_entered_at,
         demo_booked_at, revisit_on, sdr_id, ae_id, created_at)
       VALUES (${Array(28).fill('?').join(', ')})`,
    );
    const addActivity = db.prepare(
      'INSERT INTO activities (clinic_id, kind, title, body, link, at) VALUES (?, ?, ?, ?, ?, ?)',
    );
    const log = (
      clinicId: string,
      days: number,
      kind: ActivityKind,
      title: string,
      body: string | null = null,
      link: string | null = null,
    ) => addActivity.run(clinicId, kind, title, body, link, ago(days));

    for (const clinic of clinics) {
      const { id, contact, figures, contract } = clinic;
      addClinic.run(
        id,
        clinic.name,
        nameKey(clinic.name),
        clinic.city,
        clinic.state,
        clinic.sites ?? 1,
        clinic.source,
        JSON.stringify(clinic.funders ?? []),
        clinic.quote,
        contact.name,
        contact.title,
        contact.email,
        contact.phone,
        contact.consent ? ago(clinic.age) : null,
        contact.consent ? 'ticked the opt-in box' : null,
        figures?.[0] ?? null,
        figures?.[1] ?? null,
        figures?.[2] ?? null,
        figures?.[3] || null,
        clinic.nextStep ?? null,
        clinic.outcome ?? null,
        clinic.stage,
        ago(clinic.days),
        clinic.demoBooked === undefined ? null : ago(clinic.demoBooked),
        clinic.revisitOn ?? null,
        clinic.sdr ?? null,
        clinic.ae ?? null,
        ago(clinic.age),
      );
      log(id, clinic.age, 'received', `Inquiry from ${clinic.source}`, clinic.quote);
      if (clinic.demoBooked !== undefined) log(id, clinic.demoBooked, 'stage', 'Demo booked');

      if (contract) {
        const token = `demo-${id}`;
        db.prepare(
          `INSERT INTO contracts (clinic_id, token, sent_at, opens, last_opened_at, signed_at, signed_name)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          id,
          token,
          ago(contract.sent),
          contract.opens ?? 0,
          contract.lastOpened === undefined ? null : ago(contract.lastOpened),
          contract.signed === undefined ? null : ago(contract.signed),
          contract.signed === undefined ? null : contact.name,
        );
        const sender = REPS.find(([repId]) => repId === clinic.ae)![2];
        log(
          id,
          contract.sent,
          'sent',
          'Sent: Therapz Service Agreement',
          `Prefilled from the clinic record, sent from ${sender}.`,
          `/sign/${token}`,
        );
        if (contract.signed !== undefined) {
          log(id, contract.signed, 'contract', `Contract signed by ${contact.name}`);
        }
      }
    }

    log(
      'northstar',
      5,
      'contract',
      'Contract opened, not submitted',
      `Opened twice in one afternoon. Board meets ${on(-3)}.`,
    );
    log(
      'northstar',
      4,
      'received',
      'Received: Re: Service Agreement',
      '“Our counsel is comfortable with everything except clause 8. Can the export window be 90 days rather than 30?”',
    );
    db.prepare(
      'INSERT INTO blockers (clinic_id, title, body, raised_by, raised_at) VALUES (?, ?, ?, ?, ?)',
    ).run(
      'northstar',
      'Counsel flagged clause 8 — data ownership',
      `They want the 30-day export window moved to 90. Board meets ${on(-3)}, so an answer before then keeps the signature in this quarter.`,
      'Dr. Alvarez',
      ago(4),
    );
  });
}
