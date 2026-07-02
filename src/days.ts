export const DAYS = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
] as const;

export type DayName = (typeof DAYS)[number];

export const DAY_HOUR_FIELDS: Record<DayName, string> = {
  sunday: "pse__Sunday_Hours__c",
  monday: "pse__Monday_Hours__c",
  tuesday: "pse__Tuesday_Hours__c",
  wednesday: "pse__Wednesday_Hours__c",
  thursday: "pse__Thursday_Hours__c",
  friday: "pse__Friday_Hours__c",
  saturday: "pse__Saturday_Hours__c",
};

export const DAY_NOTE_FIELDS: Partial<Record<DayName, string>> = {
  monday: "pse__Monday_Notes__c",
  tuesday: "pse__Tuesday_Notes__c",
  wednesday: "pse__Wednesday_Notes__c",
  thursday: "pse__Thursday_Notes__c",
  friday: "pse__Friday_Notes__c",
};

export type HoursByDay = Partial<Record<DayName, number>>;
export type NotesByDay = Partial<Record<DayName, string>>;

export function hoursToSalesforceFields(hours: HoursByDay): Record<string, number> {
  const out: Record<string, number> = {};
  for (const day of DAYS) {
    if (hours[day] !== undefined) {
      out[DAY_HOUR_FIELDS[day]] = hours[day] ?? 0;
    }
  }
  return out;
}

export function notesToSalesforceFields(notes: NotesByDay): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [day, field] of Object.entries(DAY_NOTE_FIELDS)) {
    const value = notes[day as DayName];
    if (value !== undefined) {
      out[field] = value;
    }
  }
  return out;
}

export function zeroHourFields(): Record<string, number> {
  return hoursToSalesforceFields({
    sunday: 0,
    monday: 0,
    tuesday: 0,
    wednesday: 0,
    thursday: 0,
    friday: 0,
    saturday: 0,
  });
}

export function parseSalesforceHours(record: Record<string, unknown>): HoursByDay {
  const hours: HoursByDay = {};
  for (const day of DAYS) {
    const value = record[DAY_HOUR_FIELDS[day]];
    if (typeof value === "number") {
      hours[day] = value;
    }
  }
  return hours;
}
