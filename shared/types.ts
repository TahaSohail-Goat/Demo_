import type { Channel, Role, Source, TemplateField } from './domain.ts';

export interface Rep {
  id: string;
  name: string;
  email: string;
  role: Role;
  color: string;
  /** Date (YYYY-MM-DD) they are back, when out of office today. */
  backOn: string | null;
  openDeals: number;
}

export type Tone = 'red' | 'amber' | 'green' | 'grey';

export interface Flag {
  tone: Tone;
  text: string;
}

export interface ClinicCard {
  id: string;
  name: string;
  geo: string;
  contactName: string | null;
  source: Source;
  stage: number;
  days: number;
  sdr: string | null;
  ae: string | null;
  quote: string | null;
  facts: string | null;
  flag: Flag | null;
}

export interface Board {
  me: string;
  reps: Rep[];
  clinics: ClinicCard[];
}

export interface Blocker {
  id: number;
  title: string;
  body: string;
  raisedBy: string;
  raisedAt: string;
  days: number;
}

export interface Contract {
  token: string;
  sentAt: string;
  opens: number;
  lastOpenedAt: string | null;
  signedAt: string | null;
  signedName: string | null;
}

export type ActivityKind = 'received' | 'sent' | 'contract' | 'note' | 'stage' | 'owner';

export interface Activity {
  id: number;
  kind: ActivityKind;
  title: string;
  body: string | null;
  at: string;
  /** In-app page the recipient would reach from the message, when there is one. */
  link: string | null;
}

export interface ClinicDetail extends ClinicCard {
  city: string | null;
  state: string | null;
  sites: number;
  createdAt: string;
  demoBookedAt: string | null;
  figures: {
    clients: number | null;
    bcba: number | null;
    rbt: number | null;
    system: string | null;
  };
  funders: string[];
  nextStep: string | null;
  revisitOn: string | null;
  contact: {
    name: string | null;
    title: string | null;
    email: string | null;
    phone: string | null;
    smsConsent: boolean;
  };
  blocker: Blocker | null;
  contract: Contract | null;
  activity: Activity[];
}

export interface MessageTemplate {
  id: string;
  label: string;
  body: string;
}

export interface ComposeView {
  channel: Channel;
  status: 'clear' | 'queued' | 'blocked' | 'email' | 'unreachable';
  recipient: string;
  firstName: string;
  to: string | null;
  subtitle: string;
  banner: { title: string; body: string };
  templates: MessageTemplate[];
  primaryLabel: string;
  footnote: string | null;
}

export type RowInput = Partial<Record<TemplateField, string>>;

export interface ImportRow {
  row: number;
  status: 'ready' | 'duplicate' | 'invalid';
  name: string;
  where: string;
  source: string;
  note: string;
  badSource: boolean;
}

export interface ImportPreview {
  id: string;
  filename: string;
  rows: ImportRow[];
  ready: number;
  duplicates: number;
  invalid: number;
  splitAcross: string[];
}

export interface PublicContract {
  clinic: string;
  contactName: string | null;
  sentAt: string;
  signedAt: string | null;
  signedName: string | null;
}
