const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function assertWeekEndingSaturday(isoDate: string): void {
  if (!DATE_RE.test(isoDate)) {
    throw new Error(`Invalid date "${isoDate}". Use YYYY-MM-DD.`);
  }
  const d = parseIsoDate(isoDate);
  const weekday = d.getUTCDay();
  if (weekday !== 6) {
    const dayName = WEEKDAY_NAMES[weekday];
    const previousSaturday = suggestPreviousSaturday(isoDate);
    throw new Error(
      `weekEnding must be a Saturday. Got ${isoDate} (${dayName}). PSA weeks are Sunday–Saturday; try weekEnding: "${previousSaturday}".`,
    );
  }
}

/** If the date is a Sunday, return the previous Saturday; otherwise subtract days back to Saturday. */
export function suggestPreviousSaturday(isoDate: string): string {
  const d = parseIsoDate(isoDate);
  const weekday = d.getUTCDay();
  const daysBack = weekday === 6 ? 0 : weekday === 0 ? 1 : weekday + 1;
  d.setUTCDate(d.getUTCDate() - daysBack);
  return formatIsoDate(d);
}

export function weekRangeFromEnding(weekEnding: string): {
  startDate: string;
  endDate: string;
} {
  assertWeekEndingSaturday(weekEnding);
  const end = parseIsoDate(weekEnding);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 6);
  return {
    startDate: formatIsoDate(start),
    endDate: weekEnding,
  };
}

function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatIsoDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function sumHoursByDay(
  rows: Array<Partial<Record<string, number>>>,
  fieldByDay: Record<string, string>,
): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const field of Object.values(fieldByDay)) {
    totals[field] = 0;
  }
  for (const row of rows) {
    for (const field of Object.values(fieldByDay)) {
      totals[field] += row[field] ?? 0;
    }
  }
  return totals;
}
