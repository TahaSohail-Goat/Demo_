export function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** A YYYY-MM-DD date, read as a local day. "Monday" within the week, "Jan 4" after that. */
export function returnDay(date: string): string {
  const day = new Date(`${date}T00:00`);
  const daysAway = (day.getTime() - Date.now()) / 86_400_000;
  return daysAway < 7
    ? day.toLocaleDateString('en-US', { weekday: 'long' })
    : day.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function initials(name: string): string {
  const words = name.replace(/^(dr|mr|mrs|ms|mx|prof)\.?\s+/i, '').split(/\s+/);
  return (words[0]!.charAt(0) + (words.length > 1 ? words.at(-1)!.charAt(0) : '')).toUpperCase();
}

/** "Cedar Summit ABA" is CA, and a name with its own inner capital, NorthStar, is NS. */
export function monogram(clinic: string): string {
  const inner = clinic.match(/^([A-Z])[a-z]+([A-Z])[a-z]/);
  return inner ? inner[1]! + inner[2]! : initials(clinic);
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`;
}
