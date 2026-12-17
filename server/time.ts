export type Clock = () => Date;

const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

const TEXT_FROM = 8;
const TEXT_UNTIL = 21;

/** States that straddle two zones use the one most of their population lives in. */
const ZONE_STATES: Record<string, string> = {
  'America/New_York': 'CT DC DE FL GA IN KY MA MD ME MI NC NH NJ NY OH PA RI SC VA VT WV',
  'America/Chicago': 'AL AR IA IL KS LA MN MO MS ND NE OK SD TN TX WI',
  'America/Denver': 'CO ID MT NM UT WY',
  'America/Phoenix': 'AZ',
  'America/Los_Angeles': 'CA NV OR WA',
  'America/Anchorage': 'AK',
  'Pacific/Honolulu': 'HI',
  'America/Puerto_Rico': 'PR',
};

const STATE_ZONE = new Map(
  Object.entries(ZONE_STATES).flatMap(([zone, states]) =>
    states.split(' ').map((state) => [state, zone] as const),
  ),
);

export const isState = (code: string) => STATE_ZONE.has(code);

function hourIn(zone: string, at: Date): number {
  return Number(
    new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', hourCycle: 'h23' }).format(
      at,
    ),
  );
}

/** With no state on file, a text must be acceptable on both coasts. */
function zonesFor(state: string | null): string[] {
  const zone = state ? STATE_ZONE.get(state) : undefined;
  return zone ? [zone] : ['America/New_York', 'America/Los_Angeles'];
}

export function isQuietHours(state: string | null, at: Date): boolean {
  return zonesFor(state).some((zone) => {
    const hour = hourIn(zone, at);
    return hour < TEXT_FROM || hour >= TEXT_UNTIL;
  });
}

/** The next moment texting is allowed. Every supported zone sits on a whole-hour offset. */
export function nextTextingWindow(state: string | null, at: Date): Date {
  let next = new Date(Math.ceil(at.getTime() / HOUR) * HOUR);
  while (isQuietHours(state, next)) next = new Date(next.getTime() + HOUR);
  return next;
}

export function localTime(state: string | null, at: Date): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: zonesFor(state).at(-1)!,
    hour: 'numeric',
    minute: '2-digit',
  })
    .format(at)
    .replace(/\s/g, ' ');
}

export function daysBetween(fromIso: string, to: Date): number {
  return Math.max(0, Math.floor((to.getTime() - Date.parse(fromIso)) / DAY));
}

export function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** Calendar date on this machine, as YYYY-MM-DD. */
export function isoDate(at: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}
