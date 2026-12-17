/** Business rules both sides need to agree on. Anything here is safe to ship to the browser. */

export const STAGES = [
  { name: 'Inquiry', lane: 'SDR', clockDays: 2 },
  { name: 'Call or Email', lane: 'SDR', clockDays: 5 },
  { name: 'Demo Scheduled', lane: 'SDR', clockDays: 7 },
  { name: 'Demo Completed', lane: 'AE', clockDays: 4 },
  { name: 'Follow up after Demo', lane: 'AE', clockDays: 7 },
  { name: 'Negotiation', lane: 'AE', clockDays: 10 },
  { name: 'Sent Contract', lane: 'AE', clockDays: 4 },
  { name: 'Queries on Contract', lane: 'AE', clockDays: 6 },
  { name: 'Closed Won', lane: 'AE', clockDays: 30 },
  { name: 'Closed Lost', lane: 'AE', clockDays: 999 },
] as const;

export const STAGE = {
  inquiry: 0,
  demoScheduled: 2,
  demoCompleted: 3,
  sentContract: 6,
  contractQueries: 7,
  closedWon: 8,
  closedLost: 9,
} as const;

export const SOURCES = ['Facebook', 'Google', 'Indeed', 'Website', 'Referral'] as const;
export type Source = (typeof SOURCES)[number];

export type Role = 'SDR' | 'AE';
export type Channel = 'sms' | 'email';

/** The bulk-import contract. Order matters: a sheet with any other header row is refused. */
export const TEMPLATE_COLUMNS = [
  { field: 'name', header: 'Clinic name', rule: 'required' },
  { field: 'city', header: 'City', rule: '' },
  { field: 'state', header: 'State', rule: 'two letters' },
  { field: 'postcode', header: 'Postcode', rule: 'text — so 02134 keeps its zero' },
  { field: 'contactName', header: 'Contact name', rule: '' },
  { field: 'email', header: 'Email', rule: '' },
  { field: 'phone', header: 'Mobile', rule: 'any format, stored as +1…' },
  { field: 'source', header: 'Source', rule: 'required · one of the five' },
  { field: 'funders', header: 'Funders', rule: 'semicolons between' },
  { field: 'notes', header: 'Notes', rule: 'free text, lands on the card' },
] as const;

export type TemplateField = (typeof TEMPLATE_COLUMNS)[number]['field'];
export const MAX_IMPORT_ROWS = 2000;

export const isClosed = (stage: number) => stage >= STAGE.closedWon;

export function ownerRole(stage: number): Role {
  return STAGES[stage]!.lane;
}

interface Owned {
  stage: number;
  sdr: string | null;
  ae: string | null;
}

/** The person accountable in the current lane is missing. */
export function needsOwner(clinic: Owned): boolean {
  return ownerRole(clinic.stage) === 'SDR' ? !clinic.sdr : !clinic.ae;
}

export function isOverClock(clinic: { stage: number; days: number }): boolean {
  return !isClosed(clinic.stage) && clinic.days > STAGES[clinic.stage]!.clockDays;
}

/** First name for a greeting, without an honorific: "Dr. Luis Alvarez" is "Luis". */
export function firstName(fullName: string): string {
  return (
    fullName
      .replace(/^(dr|mr|mrs|ms|mx|prof)\.?\s+/i, '')
      .trim()
      .split(/\s+/)[0] ?? ''
  );
}

export function displayPhone(e164: string): string {
  return e164.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3');
}

const GSM_7 =
  /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\\[~\]|€]*$/;
const GSM_7_EXTENDED = /[\^{}\\[~\]|€]/g;

/** SMS is billed per segment, and one curly quote or emoji more than halves what fits. */
export function smsSegments(text: string): number {
  if (!text) return 0;
  const plain = GSM_7.test(text);
  const length = plain ? text.length + (text.match(GSM_7_EXTENDED)?.length ?? 0) : text.length;
  const [single, multi] = plain ? [160, 153] : [70, 67];
  return length <= single ? 1 : Math.ceil(length / multi);
}
