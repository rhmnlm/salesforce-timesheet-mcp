import { DAY_HOUR_FIELDS } from "./days.js";
import { sumHoursByDay } from "./week.js";

export type TaskTimeHoursRow = Record<string, number | null | undefined>;

/** Sum all task-time rows into header day-hour Salesforce fields. */
export function buildHeaderHourPatch(rows: TaskTimeHoursRow[]): Record<string, number> {
  const normalized = rows.map((row) => {
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(row)) {
      out[k] = v ?? 0;
    }
    return out;
  });
  return sumHoursByDay(normalized, DAY_HOUR_FIELDS);
}

export function totalFromHeaderPatch(patch: Record<string, number>): number {
  return Object.values(patch).reduce((a, b) => a + b, 0);
}
